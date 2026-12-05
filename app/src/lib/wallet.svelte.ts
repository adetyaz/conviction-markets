/**
 * Minimal Wallet Standard connection: works with Phantom, Solflare, Backpack
 * and any wallet that registers via the Wallet Standard. No adapter library needed.
 */
import { getWallets } from '@wallet-standard/app';
import type { Wallet, WalletAccount } from '@wallet-standard/base';
import { PublicKey, Transaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { connection, USDC_MINT } from './solana';
import { fromUsdcUnits } from './program';

const CHAIN = 'solana:devnet';
const REMEMBER_KEY = 'cm:wallet';

type ConnectFeature = {
	connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }>;
};
type DisconnectFeature = { disconnect: () => Promise<void> };
type SignTxFeature = {
	signTransaction: (
		...inputs: { account: WalletAccount; transaction: Uint8Array; chain?: string }[]
	) => Promise<{ signedTransaction: Uint8Array }[]>;
};

const isSolanaWallet = (w: Wallet) =>
	'standard:connect' in w.features && 'solana:signTransaction' in w.features;

class WalletState {
	available = $state<Wallet[]>([]);
	wallet = $state<Wallet | null>(null);
	account = $state<WalletAccount | null>(null);
	usdc = $state<number | null>(null);
	/** Opens the wallet picker dialog from anywhere in the app. */
	pickerOpen = $state(false);

	get publicKey() {
		return this.account ? new PublicKey(this.account.address) : null;
	}

	get short() {
		const a = this.account?.address ?? '';
		return a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
	}

	init() {
		const { get, on } = getWallets();
		const refresh = () => {
			this.available = get().filter(isSolanaWallet);
			this.reconnect();
		};
		refresh();
		on('register', refresh);
		on('unregister', refresh);
	}

	openPicker() {
		this.pickerOpen = true;
	}

	/** Silently reconnects the wallet used last time, if it's still authorised. */
	private async reconnect() {
		if (this.account) return;
		const name = localStorage.getItem(REMEMBER_KEY);
		const w = name && this.available.find((x) => x.name === name);
		if (!w) return;
		try {
			const { accounts } = await (w.features['standard:connect'] as ConnectFeature).connect({ silent: true });
			if (!accounts[0]) return;
			this.wallet = w;
			this.account = accounts[0];
			await this.refreshBalance();
		} catch {
			// Not authorised any more. Wait for the user to connect.
		}
	}

	async connect(w: Wallet) {
		const { accounts } = await (w.features['standard:connect'] as ConnectFeature).connect();
		const account = accounts[0] ?? w.accounts[0] ?? null;
		if (!account) throw new Error(`${w.name} didn't share an account. Unlock it and try again.`);
		this.wallet = w;
		this.account = account;
		localStorage.setItem(REMEMBER_KEY, w.name);
		await this.refreshBalance();
	}

	async disconnect() {
		const f = this.wallet?.features['standard:disconnect'] as DisconnectFeature | undefined;
		await f?.disconnect().catch(() => {});
		localStorage.removeItem(REMEMBER_KEY);
		this.wallet = null;
		this.account = null;
		this.usdc = null;
	}

	async refreshBalance() {
		if (!this.publicKey || !USDC_MINT) return;
		const ata = getAssociatedTokenAddressSync(USDC_MINT, this.publicKey);
		try {
			const b = await connection().getTokenAccountBalance(ata);
			this.usdc = fromUsdcUnits(BigInt(b.value.amount));
		} catch {
			this.usdc = 0; // no token account yet
		}
	}

	/** Mints 100 test USDC to this wallet via the server faucet. Returns the amount sent. */
	async faucet(): Promise<number> {
		if (!this.publicKey) throw new Error('Connect a wallet first.');
		const res = await fetch('/api/faucet', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ owner: this.publicKey.toBase58() })
		});
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data.message ?? `Faucet unavailable (HTTP ${res.status}). Try again.`);
		await this.refreshBalance();
		return data.amount ?? 100;
	}

	/** Sign with the wallet, send through our RPC, wait for confirmation. Returns the signature. */
	async signAndSend(tx: Transaction): Promise<string> {
		if (!this.wallet || !this.account || !this.publicKey) throw new Error('Connect a wallet first.');
		const conn = connection();
		const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
		tx.feePayer = this.publicKey;
		tx.recentBlockhash = blockhash;
		const unsigned = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
		const [{ signedTransaction }] = await (
			this.wallet.features['solana:signTransaction'] as SignTxFeature
		).signTransaction({ account: this.account, transaction: unsigned, chain: CHAIN });
		const sig = await conn.sendRawTransaction(signedTransaction);
		const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
		if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
		await this.refreshBalance();
		return sig;
	}
}

export const wallet = new WalletState();
