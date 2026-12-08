/**
 * Turns wallet, RPC and program errors into one sentence that says what happened
 * and what to do next. Falls back to the raw message when we don't recognise it.
 */

// Anchor numbers custom errors from 6000 in the order of `MarketError` in lib.rs.
const PROGRAM_ERRORS: Record<number, string> = {
	6000: 'The asset symbol is too long for the program.',
	6001: 'The post link is too long. Remove anything after the post ID and try again.',
	6002: 'The target price has to be above zero.',
	6003: 'This call’s close date has already passed. Turn on demo mode to create a 5-minute market.',
	6004: 'Enter an amount above zero.',
	6005: 'Betting has closed on this market. Refresh to see the latest state.',
	6006: 'This market is already settled. Refresh to see the result.',
	6007: 'This market hasn’t closed yet. Settle it after the countdown ends.',
	6008: 'This market isn’t settled yet. Claim after it settles.',
	6009: 'You already claimed this payout.',
	6010: 'Nothing to claim on this market.',
	6011: 'Only the resolver key can settle markets.',
	6012: 'That amount is too large. Try a smaller one.'
};

export function friendlyError(e: unknown): string {
	const raw = e instanceof Error ? e.message : typeof e === 'string' ? e : 'Unknown error';
	const s = raw.toLowerCase();

	const custom = raw.match(/"Custom":\s*(\d+)/) ?? raw.match(/custom program error: (0x[0-9a-f]+)/i);
	if (custom) {
		const code = Number(custom[1]);
		if (PROGRAM_ERRORS[code]) return PROGRAM_ERRORS[code];
	}

	if (/user rejected|rejected the request|user denied|request was rejected|user cancel/.test(s))
		return 'You cancelled in your wallet. Nothing was sent.';
	if (s.includes('no record of a prior credit') || s.includes('insufficient lamports') || s.includes('insufficient funds for fee'))
		return 'Your wallet needs devnet SOL to pay fees. Get some at faucet.solana.com, then try again.';
	if (s.includes('insufficient funds'))
		return 'Not enough test USDC in your wallet. Get 100 more from the faucet, then try again.';
	if (s.includes('block height exceeded') || s.includes('blockhash not found'))
		return 'The transaction expired before it confirmed. Try again.';
	if (s.includes('failed to fetch') || s.includes('networkerror') || s.includes('fetch failed') || s.includes('econnrefused') || s.includes('unable to reach solana devnet rpc'))
		return 'Unable to reach Solana devnet. Check your connection and try again.';
	if (s.includes('429') || s.includes('too many requests'))
		return 'The RPC is rate-limiting requests. Wait a few seconds and try again.';

	return raw;
}
