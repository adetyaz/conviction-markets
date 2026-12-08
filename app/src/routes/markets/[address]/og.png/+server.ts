import { error } from '@sveltejs/kit';
import { PublicKey } from '@solana/web3.js';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import anton from '../../../../lib/server/fonts/Anton-Regular.ttf?inline';
import barlowBold from '../../../../lib/server/fonts/BarlowCondensed-Bold.ttf?inline';
import barlowSemi from '../../../../lib/server/fonts/BarlowCondensed-SemiBold.ttf?inline';
import { serverConnection } from '../../../../lib/server/rpc';
import { PROGRAM_ID } from '../../../../lib/solana';
import { fetchMarket, fetchPosition, fromUsdcUnits, yesOdds } from '../../../../lib/program';
import { amount, callerHandle, shortAddress, shortDate, STATUS_LABEL, marketStatus, target } from '../../../../lib/format';
import type { RequestHandler } from './$types';

const font = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
const FONTS = [
	{ name: 'Anton', data: font(anton), weight: 400 as const },
	{ name: 'Barlow', data: font(barlowBold), weight: 700 as const },
	{ name: 'Barlow', data: font(barlowSemi), weight: 600 as const }
];

const C = { orange: '#ec4e10', cream: '#fff3d6', ink: '#241a0c', yellow: '#f7d94c', yes: '#1d7445', no: '#b8321a' };

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, style: Record<string, unknown>, ...children: (Node | string)[]): Node => ({
	type,
	props: { style: { display: 'flex', ...style }, children: children.length === 1 ? children[0] : children }
});

/** 1200×630 share image for a market, shown when its link is posted on X. */
export const GET: RequestHandler = async ({ params }) => {
	let address: PublicKey;
	try {
		address = new PublicKey(params.address);
	} catch {
		error(404, 'Not a market address');
	}
	const conn = serverConnection();
	let m: Awaited<ReturnType<typeof fetchMarket>>;
	try {
		m = await fetchMarket(conn, address);
	} catch (e) {
		console.error('og image: market fetch failed', e);
		error(503, 'Unable to reach Solana devnet');
	}
	if (!m) error(404, 'Market not found');
	const opener = PROGRAM_ID ? await fetchPosition(conn, PROGRAM_ID, address, m.creator).catch(() => null) : null;

	const handle = callerHandle(m.sourceUrl);
	const back = Math.round(yesOdds(m) * 100);
	const total = fromUsdcUnits(m.yesPool + m.noPool);
	const status = marketStatus(m, Date.now() / 1000);
	const y = opener ? fromUsdcUnits(opener.yesAmount) : 0;
	const n = opener ? fromUsdcUnits(opener.noAmount) : 0;
	const line =
		y >= n && y > 0
			? `${handle ? `@${handle}` : shortAddress(m.creator.toBase58())} staked ${amount(y)} tUSDC on this call`
			: n > 0
				? `A fader staked ${amount(n)} tUSDC against ${handle ? `@${handle}` : 'this call'}`
				: handle
					? `Called by @${handle}`
					: 'Back it or fade it';

	const tree = h(
		'div',
		{ width: '100%', height: '100%', boxSizing: 'border-box', flexDirection: 'column', justifyContent: 'space-between', padding: 64, background: C.orange, color: C.ink, fontFamily: 'Barlow' },
		h(
			'div',
			{ justifyContent: 'space-between', alignItems: 'center', fontSize: 34, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' },
			h('div', { color: C.cream }, 'PutUp'),
			h('div', { padding: '8px 22px', borderRadius: 999, background: C.ink, color: C.cream }, status === 'open' ? `Closes ${shortDate(m.expiryTs)}` : STATUS_LABEL[status])
		),
		h(
			'div',
			{ flexDirection: 'column' },
			h('div', { fontFamily: 'Anton', fontSize: 150, lineHeight: 1, color: C.cream }, `${m.assetSymbol} ${m.direction === 'up' ? '▲' : '▼'} ${target(m)}`),
			h('div', { marginTop: 18, fontSize: 44, fontWeight: 700 }, line)
		),
		h(
			'div',
			{ flexDirection: 'column', gap: 14, padding: 28, borderRadius: 28, background: C.cream },
			h(
				'div',
				{ justifyContent: 'space-between', fontSize: 40, fontWeight: 700 },
				h('div', { color: C.yes, textTransform: 'uppercase' }, `Back ${back}%`),
				h('div', { color: C.ink, fontWeight: 600 }, `${amount(total)} tUSDC pool`),
				h('div', { color: C.no, textTransform: 'uppercase' }, `Fade ${100 - back}%`)
			),
			h(
				'div',
				{ height: 22, gap: 6 },
				h('div', { flexGrow: Math.max(back, 2), borderRadius: 999, background: C.yes }, ''),
				h('div', { flexGrow: Math.max(100 - back, 2), borderRadius: 999, background: C.no }, '')
			)
		)
	);

	const svg = await satori(tree as never, { width: 1200, height: 630, fonts: FONTS });
	const png = new Resvg(svg).render().asPng();
	return new Response(new Uint8Array(png), {
		headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=60' }
	});
};
