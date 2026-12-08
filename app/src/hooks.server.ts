import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';

// Node gives each IPv6/IPv4 address only 250 ms to connect before giving up. On slow
// links (about 1 s to connect, no IPv6) every outbound call (Groq, CoinGecko, RPC) then
// fails with ETIMEDOUT. Allow 2 s per address instead.
setDefaultAutoSelectFamilyAttemptTimeout(2000);
