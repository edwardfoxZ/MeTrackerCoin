/**
 * Long-running memecoins that are always included in discovery.
 * Addresses are pinned so that copycats with the same ticker are never picked up.
 * Verify an address on a block explorer before adding it.
 */
export const SEED_TOKENS: { chainId: string; address: string }[] = [
  { chainId: "solana", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" }, // BONK
  { chainId: "solana", address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" }, // WIF
  { chainId: "solana", address: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5" }, // MEW
  { chainId: "solana", address: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr" }, // POPCAT
  { chainId: "solana", address: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump" }, // FARTCOIN
  { chainId: "ethereum", address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933" }, // PEPE
  { chainId: "ethereum", address: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE" }, // SHIB
  { chainId: "ethereum", address: "0xcf0C122c6b73ff809C693DB761e7BaeBe62b6a2E" }, // FLOKI
  { chainId: "ethereum", address: "0xE0f63A424a4439cBE457D80E4f4b51aD25b2c56C" }, // SPX
  { chainId: "ethereum", address: "0xaaeE1A9723aaDB7afA2810263653A34bA2C21C7a" }, // MOG
  { chainId: "base", address: "0x532f27101965dd16442E59d40670FaF5eBB142E4" }, // BRETT
];

/** EVM addresses are case-insensitive; Solana (base58) addresses are not. */
export const tokenKey = (chainId: string, address: string) =>
  `${chainId}:${address.startsWith("0x") ? address.toLowerCase() : address}`;

export const SEED_KEYS: ReadonlySet<string> = new Set(SEED_TOKENS.map((s) => tokenKey(s.chainId, s.address)));
