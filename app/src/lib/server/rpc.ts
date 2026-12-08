import { Connection } from '@solana/web3.js';
import { RPC_URL } from '$app/env/private';

export { RPC_URL };

let _conn: Connection | null = null;
/** Server-side connection straight to the RPC provider (key included). */
export const serverConnection = () => (_conn ??= new Connection(RPC_URL, 'confirmed'));
