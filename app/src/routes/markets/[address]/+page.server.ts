import { PublicKey } from '@solana/web3.js';
import { serverConnection } from '../../../lib/server/rpc';
import { fetchMarket, fromUsdcUnits, marketQuestion } from '../../../lib/program';
import { amount, callerHandle } from '../../../lib/format';
import type { PageServerLoad } from './$types';

/** Text for link previews (X cards). The page itself loads the market in the browser. */
export const load: PageServerLoad = async ({ params }) => {
	try {
		const m = await fetchMarket(serverConnection(), new PublicKey(params.address));
		if (!m) return { og: null };
		const handle = callerHandle(m.sourceUrl);
		return {
			og: {
				title: `${handle ? `@${handle}: ` : ''}${marketQuestion(m)}`,
				description: `${amount(fromUsdcUnits(m.yesPool + m.noPool))} tUSDC on it so far. Back the call or fade it on PutUp.`
			}
		};
	} catch {
		return { og: null };
	}
};
