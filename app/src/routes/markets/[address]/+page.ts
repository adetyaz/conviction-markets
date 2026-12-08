import { error } from '@sveltejs/kit';
import { PublicKey } from '@solana/web3.js';
import type { PageLoad } from './$types';

/** Rejects malformed addresses before the page tries to read the chain. */
export const load: PageLoad = ({ params, data }) => {
	try {
		new PublicKey(params.address);
	} catch {
		error(404, 'This link doesn’t contain a valid market address. Check that it was copied in full.', { kind: 'market' });
	}
	return { ...data, address: params.address };
};
