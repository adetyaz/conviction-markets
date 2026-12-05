// @solana/spl-token (via spl-token-metadata) reads the Node `Buffer` global when its module loads.
// Browsers don't have it, so every page that touched Solana crashed during hydration.
// Client hooks are evaluated before any route code, so defining it here is early enough.
import { Buffer } from 'buffer';

globalThis.Buffer ??= Buffer;
