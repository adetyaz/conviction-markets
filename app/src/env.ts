import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value ?? '';

/** All config lives here. Copy .env.example to .env and fill it in. */
export const variables = defineEnvVars({
	LLM_API_KEY: {
		schema: optional,
		description: 'API key for the AI provider. Free Groq key: console.groq.com'
	},
	LLM_BASE_URL: {
		schema: (v) => v || 'https://api.groq.com/openai/v1',
		description: 'Any OpenAI-compatible endpoint (Groq, Gemini, Ollama)'
	},
	LLM_MODEL: {
		schema: (v) => v || 'openai/gpt-oss-120b',
		description: 'Model name for the AI provider'
	},
	CG_API_KEY: { schema: optional, description: 'CoinGecko API key' },
	CG_PRO: {
		schema: (v) => v === 'true',
		description: 'true for a paid/Analyst CoinGecko key, false for a demo key'
	},
	RPC_URL: {
		schema: (v) => v || 'https://api.devnet.solana.com',
		description: 'Solana devnet RPC URL with API key (OrbitFlare). Server only: the browser goes through /api/rpc'
	},
	PUBLIC_PROGRAM_ID: {
		public: true,
		schema: optional,
		description: 'Deployed conviction_markets program ID'
	},
	PUBLIC_USDC_MINT: {
		public: true,
		schema: optional,
		description: 'Test USDC mint (created by scripts/setup-devnet.ts)'
	},
	PUBLIC_RESOLVER: {
		public: true,
		schema: optional,
		description: 'Admin public key that settles markets'
	},
	ADMIN_SECRET_KEY: {
		schema: optional,
		description: 'Admin keypair as a JSON array (settles markets, runs the faucet). Server only.'
	}
});
