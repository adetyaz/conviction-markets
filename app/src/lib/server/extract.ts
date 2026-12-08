import { fetchRetry } from './net';
import { LLM_API_KEY, LLM_BASE_URL, LLM_MODEL } from '$app/env/private';
import { ExtractionSchema, type Extraction } from '../schema';

/**
 * Works with any OpenAI-compatible chat API. Defaults to Groq's free tier.
 *   Groq:   LLM_BASE_URL=https://api.groq.com/openai/v1
 *   Gemini: LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
 *   Ollama: LLM_BASE_URL=http://localhost:11434/v1   (no key needed, local only)
 */
const BASE_URL = LLM_BASE_URL;
const MODEL = LLM_MODEL;

const SYSTEM = `You extract trading calls from social media posts. Reply with JSON only.

A CALL is the author's own clear view that an asset will go up or down.
Extract ONLY when the author commits to a direction on a specific asset.

Count as calls:
- "Buying SOL here, $300 by March" -> SOL up, target_price 300
- "Long JUP, this doubles" -> JUP up, target_pct 100
- "Sold all my BONK, it's done" -> BONK down
- "ETH to 2k before 5k" -> ETH down, target_price 2000

Do NOT count:
- Price recaps ("SOL up 8% today")
- Questions or neutral commentary ("What do we think about WIF?")
- Other people's trades ("Whale X just bought JUP")
- Jokes, sarcasm, or ads
- Hype with no asset ("we're so back")

Rules:
- Fill target_price, target_pct, timeframe_days ONLY if the author states them. Never guess. Otherwise null.
- Relative times ("by end of month", "this week") -> days from the post date.
- A year as the deadline ("2026 prediction", "in 2026", "by end of 2026") -> days from the post date to December 31 of that year.
- confidence: high = explicit position or target; medium = clear opinion; low = hedged ("could", "might").
- asset_symbol: uppercase ticker without $.
- quote: copied exactly from the post.

JSON shape:
{"calls":[{"asset_symbol":"SOL","direction":"up","target_price":300,"target_pct":null,"timeframe_days":90,"confidence":"high","quote":"..."}],"reason":"one sentence"}
If there are no calls: {"calls":[],"reason":"..."}`;

export async function extractCalls(postText: string, postDateIso?: string): Promise<Extraction> {
	if (!LLM_API_KEY && !BASE_URL.includes('localhost')) {
		throw new Error('LLM_API_KEY is not set. Get a free key at console.groq.com and add it to .env');
	}

	const res = await fetchRetry(`${BASE_URL}/chat/completions`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			...(LLM_API_KEY ? { Authorization: `Bearer ${LLM_API_KEY}` } : {})
		},
		body: JSON.stringify({
			model: MODEL,
			temperature: 0,
			response_format: { type: 'json_object' },
			messages: [
				{ role: 'system', content: SYSTEM },
				{
					role: 'user',
					content: `Post date: ${postDateIso ?? new Date().toISOString()}\n\nPost:\n"""\n${postText}\n"""`
				}
			]
		}),
		timeoutMs: 30_000
	}).catch(() => {
		throw new Error('Unable to reach the AI service. Try again in a few seconds.');
	});

	if (res.status === 429) throw new Error('AI rate limit hit (free tier). Wait a minute and try again.');
	if (!res.ok) throw new Error(`AI request failed: ${res.status} ${await res.text()}`);

	const data = await res.json();
	const content: string = data.choices?.[0]?.message?.content ?? '';
	let parsed: unknown;
	try {
		parsed = JSON.parse(content);
	} catch {
		throw new Error('AI did not return valid JSON');
	}
	return ExtractionSchema.parse(parsed);
}
