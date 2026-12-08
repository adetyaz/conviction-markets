import type { Connection } from '@solana/web3.js';
import bs58 from 'bs58';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends a signed transaction and waits until it is confirmed.
 * RPCs can drop a transaction silently, so it is re-sent every 2 s until it lands
 * or its blockhash expires. Confirmation is polled over HTTP, so no WebSocket is needed.
 * Throws the program error if the transaction lands but fails.
 */
export async function sendAndConfirm(
	conn: Connection,
	signed: Uint8Array,
	lastValidBlockHeight: number
): Promise<string> {
	// The signature is the first 64 bytes after the 1-byte signature count.
	const signature = bs58.encode(signed.slice(1, 65));
	// First send runs preflight, so program errors come back right away.
	// RPC providers spread calls over nodes a few slots apart, so preflight can land on a node
	// that hasn't seen our (fresh) blockhash yet. That isn't a real failure: wait and try again.
	for (let attempt = 0; ; attempt++) {
		try {
			await conn.sendRawTransaction(signed, { maxRetries: 0, preflightCommitment: 'confirmed' });
			break;
		} catch (e) {
			if (!/blockhash not found/i.test(String((e as Error)?.message ?? e))) throw e;
			if (attempt >= 4) {
				// Still unknown after ~5 s: send without preflight and let the confirmation loop decide.
				await conn.sendRawTransaction(signed, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
				break;
			}
			await sleep(1000);
		}
	}

	let lastSend = Date.now();
	for (;;) {
		await sleep(1000);
		const { value } = await conn.getSignatureStatuses([signature]);
		const status = value[0];
		if (status?.err) throw new Error(`Transaction failed: ${JSON.stringify(status.err)}`);
		if (status && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized'))
			return signature;
		if ((await conn.getBlockHeight('confirmed')) > lastValidBlockHeight) {
			// One last look: it may have landed in the final slots.
			const last = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
			if (last && !last.err && last.confirmationStatus) return signature;
			throw new Error('block height exceeded: the transaction expired before it confirmed');
		}
		if (Date.now() - lastSend >= 2000) {
			await conn.sendRawTransaction(signed, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
			lastSend = Date.now();
		}
	}
}
