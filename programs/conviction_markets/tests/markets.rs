//! Runs the real program logic natively against the real SPL Token program.
//! `cargo test` from the project root.

use anchor_lang::{InstructionData, ToAccountMetas};
use anchor_spl::token::spl_token;
use conviction_markets::{accounts, instruction, Direction, Market, Outcome, Position, Side};
use solana_program_test::{processor, ProgramTest, ProgramTestContext};
use solana_sdk::{
    account_info::AccountInfo,
    clock::Clock,
    entrypoint::ProgramResult,
    instruction::{Instruction, InstructionError},
    program_pack::Pack,
    pubkey::Pubkey,
    signature::{Keypair, Signer},
    system_instruction,
    transaction::{Transaction, TransactionError},
};

const USDC: u64 = 1_000_000; // 6 decimals
const ERR_BETTING_CLOSED: u32 = 6005;
const ERR_NOT_EXPIRED: u32 = 6007;
const ERR_ALREADY_CLAIMED: u32 = 6009;
const ERR_NOTHING_TO_CLAIM: u32 = 6010;
const ERR_UNAUTHORIZED: u32 = 6011;

fn process(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    // Anchor's entry wants 'info lifetimes tied together; leak for the test process.
    let accounts = Box::leak(Box::new(accounts.to_vec()));
    conviction_markets::entry(program_id, accounts, data)
}

struct Env {
    ctx: ProgramTestContext,
    mint: Keypair,
    resolver: Keypair,
}

async fn setup() -> Env {
    let pt = ProgramTest::new("conviction_markets", conviction_markets::ID, processor!(process));
    let mut ctx = pt.start_with_context().await;
    let mint = Keypair::new();
    let resolver = Keypair::new();
    let payer = ctx.payer.insecure_clone();
    let rent = ctx.banks_client.get_rent().await.unwrap();
    let ixs = [
        system_instruction::create_account(
            &payer.pubkey(),
            &mint.pubkey(),
            rent.minimum_balance(spl_token::state::Mint::LEN),
            spl_token::state::Mint::LEN as u64,
            &spl_token::ID,
        ),
        spl_token::instruction::initialize_mint2(&spl_token::ID, &mint.pubkey(), &payer.pubkey(), None, 6)
            .unwrap(),
    ];
    send(&mut ctx, &ixs, &[&payer, &mint]).await.unwrap();
    Env { ctx, mint, resolver }
}

async fn send(
    ctx: &mut ProgramTestContext,
    ixs: &[Instruction],
    signers: &[&Keypair],
) -> Result<(), TransactionError> {
    let blockhash = ctx.get_new_latest_blockhash().await.unwrap();
    let tx = Transaction::new_signed_with_payer(ixs, Some(&signers[0].pubkey()), signers, blockhash);
    ctx.banks_client
        .process_transaction(tx)
        .await
        .map_err(|e| e.unwrap())
}

fn custom(err: Result<(), TransactionError>) -> u32 {
    match err {
        Err(TransactionError::InstructionError(_, InstructionError::Custom(c))) => c,
        other => panic!("expected a custom program error, got {other:?}"),
    }
}

/// A funded user with a token account holding `amount` test USDC.
async fn user(env: &mut Env, amount: u64) -> (Keypair, Pubkey) {
    let kp = Keypair::new();
    let ta = Keypair::new();
    let payer = env.ctx.payer.insecure_clone();
    let rent = env.ctx.banks_client.get_rent().await.unwrap();
    let ixs = [
        system_instruction::transfer(&payer.pubkey(), &kp.pubkey(), 1_000_000_000),
        system_instruction::create_account(
            &payer.pubkey(),
            &ta.pubkey(),
            rent.minimum_balance(spl_token::state::Account::LEN),
            spl_token::state::Account::LEN as u64,
            &spl_token::ID,
        ),
        spl_token::instruction::initialize_account3(&spl_token::ID, &ta.pubkey(), &env.mint.pubkey(), &kp.pubkey())
            .unwrap(),
        spl_token::instruction::mint_to(&spl_token::ID, &env.mint.pubkey(), &ta.pubkey(), &payer.pubkey(), &[], amount)
            .unwrap(),
    ];
    send(&mut env.ctx, &ixs, &[&payer, &ta]).await.unwrap();
    (kp, ta.pubkey())
}

async fn now(ctx: &mut ProgramTestContext) -> i64 {
    ctx.banks_client.get_sysvar::<Clock>().await.unwrap().unix_timestamp
}

async fn warp_to(ctx: &mut ProgramTestContext, ts: i64) {
    let mut clock = ctx.banks_client.get_sysvar::<Clock>().await.unwrap();
    clock.unix_timestamp = ts;
    ctx.set_sysvar(&clock);
}

fn pdas(creator: &Pubkey, id: u64) -> (Pubkey, Pubkey) {
    let (market, _) =
        Pubkey::find_program_address(&[b"market", creator.as_ref(), &id.to_le_bytes()], &conviction_markets::ID);
    let (vault, _) = Pubkey::find_program_address(&[b"vault", market.as_ref()], &conviction_markets::ID);
    (market, vault)
}

fn position_pda(market: &Pubkey, user: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"position", market.as_ref(), user.as_ref()], &conviction_markets::ID).0
}

/// Creates an "SOL >= $100" market expiring in 1 hour. Returns (market, vault, expiry).
async fn create(env: &mut Env, id: u64) -> (Pubkey, Pubkey, i64) {
    let creator = env.ctx.payer.insecure_clone();
    let (market, vault) = pdas(&creator.pubkey(), id);
    let expiry = now(&mut env.ctx).await + 3600;
    let ix = Instruction {
        program_id: conviction_markets::ID,
        accounts: accounts::CreateMarket {
            creator: creator.pubkey(),
            resolver: env.resolver.pubkey(),
            mint: env.mint.pubkey(),
            market,
            vault,
            token_program: spl_token::ID,
            system_program: solana_sdk::system_program::ID,
        }
        .to_account_metas(None),
        data: instruction::CreateMarket {
            market_id: id,
            asset_symbol: "SOL".into(),
            direction: Direction::Up,
            threshold_price: 100 * USDC,
            expiry_ts: expiry,
            source_url: "https://x.com/someone/status/1".into(),
        }
        .data(),
    };
    send(&mut env.ctx, &[ix], &[&creator]).await.unwrap();
    (market, vault, expiry)
}

async fn bet(env: &mut Env, market: Pubkey, vault: Pubkey, user: &Keypair, ta: Pubkey, side: Side, amount: u64)
    -> Result<(), TransactionError>
{
    let ix = Instruction {
        program_id: conviction_markets::ID,
        accounts: accounts::Bet {
            user: user.pubkey(),
            market,
            mint: env.mint.pubkey(),
            vault,
            user_token: ta,
            position: position_pda(&market, &user.pubkey()),
            token_program: spl_token::ID,
            system_program: solana_sdk::system_program::ID,
        }
        .to_account_metas(None),
        data: instruction::Bet { side, amount }.data(),
    };
    send(&mut env.ctx, &[ix], &[user]).await
}

async fn resolve(env: &mut Env, market: Pubkey, signer: &Keypair, price: u64) -> Result<(), TransactionError> {
    let ix = Instruction {
        program_id: conviction_markets::ID,
        accounts: accounts::Resolve { resolver: signer.pubkey(), market }.to_account_metas(None),
        data: instruction::Resolve { final_price: price, void: false }.data(),
    };
    let payer = env.ctx.payer.insecure_clone();
    send(&mut env.ctx, &[ix], &[&payer, signer]).await
}

async fn claim(env: &mut Env, market: Pubkey, vault: Pubkey, user: &Keypair, ta: Pubkey) -> Result<(), TransactionError> {
    let ix = Instruction {
        program_id: conviction_markets::ID,
        accounts: accounts::Claim {
            user: user.pubkey(),
            market,
            mint: env.mint.pubkey(),
            vault,
            user_token: ta,
            position: position_pda(&market, &user.pubkey()),
            token_program: spl_token::ID,
        }
        .to_account_metas(None),
        data: instruction::Claim {}.data(),
    };
    send(&mut env.ctx, &[ix], &[user]).await
}

async fn balance(ctx: &mut ProgramTestContext, ta: Pubkey) -> u64 {
    let acc = ctx.banks_client.get_account(ta).await.unwrap().unwrap();
    spl_token::state::Account::unpack(&acc.data).unwrap().amount
}

async fn load<T: anchor_lang::AccountDeserialize>(ctx: &mut ProgramTestContext, key: Pubkey) -> T {
    let acc = ctx.banks_client.get_account(key).await.unwrap().unwrap();
    T::try_deserialize(&mut acc.data.as_slice()).unwrap()
}

#[tokio::test]
async fn full_flow_pays_winners_pro_rata() {
    let mut env = setup().await;
    let (market, vault, expiry) = create(&mut env, 1).await;
    let (alice, alice_ta) = user(&mut env, 100 * USDC).await;
    let (bob, bob_ta) = user(&mut env, 100 * USDC).await;
    let (carol, carol_ta) = user(&mut env, 100 * USDC).await;

    bet(&mut env, market, vault, &alice, alice_ta, Side::Yes, 30 * USDC).await.unwrap();
    bet(&mut env, market, vault, &bob, bob_ta, Side::No, 70 * USDC).await.unwrap();
    bet(&mut env, market, vault, &carol, carol_ta, Side::Yes, 20 * USDC).await.unwrap();

    let m: Market = load(&mut env.ctx, market).await;
    assert_eq!((m.yes_pool, m.no_pool), (50 * USDC, 70 * USDC));
    assert_eq!(balance(&mut env.ctx, vault).await, 120 * USDC);

    // Too early to resolve.
    let resolver = env.resolver.insecure_clone();
    assert_eq!(custom(resolve(&mut env, market, &resolver, 150 * USDC).await), ERR_NOT_EXPIRED);

    warp_to(&mut env.ctx, expiry + 1).await;

    // Betting is closed after expiry.
    assert_eq!(
        custom(bet(&mut env, market, vault, &alice, alice_ta, Side::Yes, USDC).await),
        ERR_BETTING_CLOSED
    );

    // Only the resolver can resolve.
    assert_eq!(custom(resolve(&mut env, market, &bob, 150 * USDC).await), ERR_UNAUTHORIZED);

    // SOL closes at $150 >= $100 -> YES wins.
    resolve(&mut env, market, &resolver, 150 * USDC).await.unwrap();
    let m: Market = load(&mut env.ctx, market).await;
    assert_eq!(m.outcome, Outcome::Yes);

    // Winners split the whole 120 pot by stake: alice 30/50, carol 20/50.
    claim(&mut env, market, vault, &alice, alice_ta).await.unwrap();
    claim(&mut env, market, vault, &carol, carol_ta).await.unwrap();
    assert_eq!(balance(&mut env.ctx, alice_ta).await, 70 * USDC + 72 * USDC);
    assert_eq!(balance(&mut env.ctx, carol_ta).await, 80 * USDC + 48 * USDC);
    assert_eq!(balance(&mut env.ctx, vault).await, 0);

    // No double claims; losers get nothing.
    assert_eq!(custom(claim(&mut env, market, vault, &alice, alice_ta).await), ERR_ALREADY_CLAIMED);
    assert_eq!(custom(claim(&mut env, market, vault, &bob, bob_ta).await), ERR_NOTHING_TO_CLAIM);
    let p: Position = load(&mut env.ctx, position_pda(&market, &alice.pubkey())).await;
    assert!(p.claimed);
}

#[tokio::test]
async fn empty_winning_side_voids_and_refunds() {
    let mut env = setup().await;
    let (market, vault, expiry) = create(&mut env, 2).await;
    let (alice, alice_ta) = user(&mut env, 100 * USDC).await;

    bet(&mut env, market, vault, &alice, alice_ta, Side::Yes, 40 * USDC).await.unwrap();
    warp_to(&mut env.ctx, expiry + 1).await;

    // SOL closes at $80 < $100 -> NO would win, but nobody bet NO -> void.
    let resolver = env.resolver.insecure_clone();
    resolve(&mut env, market, &resolver, 80 * USDC).await.unwrap();
    let m: Market = load(&mut env.ctx, market).await;
    assert_eq!(m.outcome, Outcome::Void);

    claim(&mut env, market, vault, &alice, alice_ta).await.unwrap();
    assert_eq!(balance(&mut env.ctx, alice_ta).await, 100 * USDC);
}
