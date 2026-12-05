//! Conviction Markets: parimutuel YES/NO markets on public trading calls.
//!
//! Flow: create_market -> bet (until expiry) -> resolve (after expiry) -> claim.
//! Losers' pool is split pro rata among winners. If nobody bet on the winning
//! side (or the market is voided), everyone gets their stake back.
//!
//! Resolution is admin/keeper-signed for the hackathon MVP. Swap `resolve` for a
//! Pyth-verified version on Dec 5 (see TODO in `resolve`).

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

declare_id!("GLDo5CpSNuhvoGHC2ayzp6v8oFghj65CxHFmvTg6rSuF"); // placeholder: run `anchor keys sync` to use your own

pub const MAX_SYMBOL_LEN: usize = 16;
pub const MAX_SOURCE_LEN: usize = 200;

#[program]
pub mod conviction_markets {
    use super::*;

    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: u64,
        asset_symbol: String,
        direction: Direction,
        threshold_price: u64, // USD price x 10^9 (see PRICE_DECIMALS in app/src/lib/program.ts)
        expiry_ts: i64,
        source_url: String,
    ) -> Result<()> {
        require!(asset_symbol.len() <= MAX_SYMBOL_LEN, MarketError::SymbolTooLong);
        require!(source_url.len() <= MAX_SOURCE_LEN, MarketError::SourceTooLong);
        require!(threshold_price > 0, MarketError::InvalidThreshold);
        let now = Clock::get()?.unix_timestamp;
        require!(expiry_ts > now, MarketError::ExpiryInPast);

        let m = &mut ctx.accounts.market;
        m.creator = ctx.accounts.creator.key();
        m.resolver = ctx.accounts.resolver.key();
        m.mint = ctx.accounts.mint.key();
        m.vault = ctx.accounts.vault.key();
        m.market_id = market_id;
        m.asset_symbol = asset_symbol;
        m.direction = direction;
        m.threshold_price = threshold_price;
        m.created_ts = now;
        m.expiry_ts = expiry_ts;
        m.source_url = source_url;
        m.yes_pool = 0;
        m.no_pool = 0;
        m.outcome = Outcome::Unresolved;
        m.final_price = 0;
        m.bump = ctx.bumps.market;
        m.vault_bump = ctx.bumps.vault;
        Ok(())
    }

    pub fn bet(ctx: Context<Bet>, side: Side, amount: u64) -> Result<()> {
        require!(amount > 0, MarketError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let market = &mut ctx.accounts.market;
        require!(market.outcome == Outcome::Unresolved, MarketError::AlreadyResolved);
        require!(now < market.expiry_ts, MarketError::BettingClosed);

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.user_token.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        let pos = &mut ctx.accounts.position;
        if pos.user == Pubkey::default() {
            pos.user = ctx.accounts.user.key();
            pos.market = market.key();
            pos.bump = ctx.bumps.position;
        }
        match side {
            Side::Yes => {
                market.yes_pool = market.yes_pool.checked_add(amount).ok_or(MarketError::Overflow)?;
                pos.yes_amount = pos.yes_amount.checked_add(amount).ok_or(MarketError::Overflow)?;
            }
            Side::No => {
                market.no_pool = market.no_pool.checked_add(amount).ok_or(MarketError::Overflow)?;
                pos.no_amount = pos.no_amount.checked_add(amount).ok_or(MarketError::Overflow)?;
            }
        }
        emit!(BetPlaced { market: market.key(), user: pos.user, side, amount });
        Ok(())
    }

    /// MVP: the resolver submits the final price after expiry.
    /// TODO(Dec 5): read a Pyth PriceUpdateV2 account instead of trusting `final_price`.
    pub fn resolve(ctx: Context<Resolve>, final_price: u64, void: bool) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.market;
        require!(m.outcome == Outcome::Unresolved, MarketError::AlreadyResolved);
        require!(now >= m.expiry_ts, MarketError::NotExpired);

        m.final_price = final_price;
        m.outcome = if void {
            Outcome::Void
        } else {
            let call_hit = match m.direction {
                Direction::Up => final_price >= m.threshold_price,
                Direction::Down => final_price <= m.threshold_price,
            };
            let winning_pool = if call_hit { m.yes_pool } else { m.no_pool };
            if winning_pool == 0 {
                Outcome::Void // nobody to pay out to: refund everyone
            } else if call_hit {
                Outcome::Yes
            } else {
                Outcome::No
            }
        };
        emit!(MarketResolved { market: m.key(), outcome: m.outcome, final_price });
        Ok(())
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let m = &ctx.accounts.market;
        let pos = &mut ctx.accounts.position;
        require!(m.outcome != Outcome::Unresolved, MarketError::NotResolved);
        require!(!pos.claimed, MarketError::AlreadyClaimed);

        let total = (m.yes_pool as u128) + (m.no_pool as u128);
        let payout: u128 = match m.outcome {
            Outcome::Void => (pos.yes_amount as u128) + (pos.no_amount as u128),
            Outcome::Yes => (pos.yes_amount as u128) * total / (m.yes_pool as u128),
            Outcome::No => (pos.no_amount as u128) * total / (m.no_pool as u128),
            Outcome::Unresolved => unreachable!(),
        };
        let payout = u64::try_from(payout).map_err(|_| MarketError::Overflow)?;
        pos.claimed = true;
        require!(payout > 0, MarketError::NothingToClaim);

        let creator = m.creator;
        let id_bytes = m.market_id.to_le_bytes();
        let seeds: &[&[u8]] = &[b"market", creator.as_ref(), &id_bytes, &[m.bump]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.user_token.to_account_info(),
                    authority: ctx.accounts.market.to_account_info(),
                },
                &[seeds],
            ),
            payout,
            ctx.accounts.mint.decimals,
        )?;
        emit!(Claimed { market: ctx.accounts.market.key(), user: pos.user, amount: payout });
        Ok(())
    }
}

// ---------- Accounts ----------

#[derive(Accounts)]
#[instruction(market_id: u64)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    /// CHECK: any key; it alone may resolve this market.
    pub resolver: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = creator,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", creator.key().as_ref(), &market_id.to_le_bytes()],
        bump
    )]
    pub market: Account<'info, Market>,
    #[account(
        init,
        payer = creator,
        token::mint = mint,
        token::authority = market,
        seeds = [b"vault", market.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Bet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(mut, has_one = mint, has_one = vault)]
    pub market: Account<'info, Market>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub resolver: Signer<'info>,
    #[account(mut, has_one = resolver @ MarketError::Unauthorized)]
    pub market: Account<'info, Market>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub user: Signer<'info>,
    #[account(has_one = mint, has_one = vault)]
    pub market: Account<'info, Market>,
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [b"position", market.key().as_ref(), user.key().as_ref()],
        bump = position.bump,
        constraint = position.user == user.key() @ MarketError::Unauthorized
    )]
    pub position: Account<'info, Position>,
    pub token_program: Program<'info, Token>,
}

// ---------- State ----------

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub resolver: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub market_id: u64,
    #[max_len(MAX_SYMBOL_LEN)]
    pub asset_symbol: String,
    pub direction: Direction,
    pub threshold_price: u64,
    pub created_ts: i64,
    pub expiry_ts: i64,
    #[max_len(MAX_SOURCE_LEN)]
    pub source_url: String,
    pub yes_pool: u64,
    pub no_pool: u64,
    pub outcome: Outcome,
    pub final_price: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub user: Pubkey,
    pub market: Pubkey,
    pub yes_amount: u64,
    pub no_amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Direction {
    Up,
    Down,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Side {
    Yes,
    No,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Outcome {
    Unresolved,
    Yes,
    No,
    Void,
}

// ---------- Events & errors ----------

#[event]
pub struct BetPlaced {
    pub market: Pubkey,
    pub user: Pubkey,
    pub side: Side,
    pub amount: u64,
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub outcome: Outcome,
    pub final_price: u64,
}

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub user: Pubkey,
    pub amount: u64,
}

#[error_code]
pub enum MarketError {
    #[msg("Asset symbol too long")]
    SymbolTooLong,
    #[msg("Source URL too long")]
    SourceTooLong,
    #[msg("Threshold price must be > 0")]
    InvalidThreshold,
    #[msg("Expiry must be in the future")]
    ExpiryInPast,
    #[msg("Amount must be > 0")]
    ZeroAmount,
    #[msg("Betting is closed for this market")]
    BettingClosed,
    #[msg("Market already resolved")]
    AlreadyResolved,
    #[msg("Market has not expired yet")]
    NotExpired,
    #[msg("Market not resolved yet")]
    NotResolved,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Arithmetic overflow")]
    Overflow,
}
