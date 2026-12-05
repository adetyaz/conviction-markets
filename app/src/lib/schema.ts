import { z } from 'zod';

/** One trading call pulled out of a post. */
export const CallSchema = z.object({
	asset_symbol: z.string().min(1).max(16),
	direction: z.enum(['up', 'down']),
	target_price: z.number().positive().nullable(),
	target_pct: z.number().nullable(),
	timeframe_days: z.number().int().positive().nullable(),
	confidence: z.enum(['low', 'medium', 'high']),
	quote: z.string().max(280)
});

export const ExtractionSchema = z.object({
	calls: z.array(CallSchema),
	reason: z.string()
});

export type Call = z.infer<typeof CallSchema>;
export type Extraction = z.infer<typeof ExtractionSchema>;

/** Parameters ready for the on-chain `create_market` instruction. */
export interface MarketParams {
	asset_symbol: string;
	direction: 'up' | 'down';
	threshold_price_usd: number; // scale by 1e6 for the program
	spot_price_usd: number;
	expiry_ts: number; // unix seconds
	source_url: string;
	question: string;
	defaults_used: string[]; // fields we filled in, not the author
}

/** What /api/extract returns for each call. */
export interface ExtractedCall {
	call: Call;
	market: MarketParams | null;
	skipped_reason: string | null;
}
