/**
 * What /api/rpc will forward to the RPC provider. The route spends the site's
 * provider key on behalf of anyone who can reach it, so it forwards only the
 * calls the site's own pages make.
 */

/** JSON-RPC methods the wallet, stake and Grail Grove flows use. */
export const ALLOWED_RPC_METHODS: ReadonlySet<string> = new Set([
  "getAccountInfo",
  "getMultipleAccounts",
  "getBalance",
  "getTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getMinimumBalanceForRentExemption",
  "getLatestBlockhash",
  "getBlockHeight",
  "getSlot",
  "getEpochInfo",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "simulateTransaction",
  "sendTransaction",
  // The costly one: allowed for the Grail Grove program alone, see below.
  "getProgramAccounts",
]);

/** web3.js batches rarely; nothing on the site sends more than a few calls. */
export const MAX_BATCH_SIZE = 10;
/** A full-size transaction is about 1.7 KB in base64. */
export const MAX_BODY_BYTES = 16 * 1024;

export type RpcValidation =
  | { ok: true; calls: number }
  | { ok: false; error: string };

function validateCall(call: unknown, programId: string): string | null {
  if (typeof call !== "object" || call === null || Array.isArray(call)) {
    return "Not a JSON-RPC request";
  }
  const { method, params } = call as { method?: unknown; params?: unknown };
  if (typeof method !== "string") return "Not a JSON-RPC request";
  if (!ALLOWED_RPC_METHODS.has(method)) {
    return `Method not allowed: ${method.slice(0, 64)}`;
  }
  if (
    method === "getProgramAccounts" &&
    !(Array.isArray(params) && params[0] === programId)
  ) {
    return "getProgramAccounts is allowed for the Grail Grove program only";
  }
  return null;
}

/**
 * Checks a parsed request body: one call or a batch, every method on the list,
 * and getProgramAccounts only against `programId`.
 */
export function validateRpcPayload(
  payload: unknown,
  programId: string,
): RpcValidation {
  const calls = Array.isArray(payload) ? payload : [payload];
  if (calls.length === 0) return { ok: false, error: "Empty batch" };
  if (calls.length > MAX_BATCH_SIZE) {
    return { ok: false, error: `Batch larger than ${MAX_BATCH_SIZE}` };
  }
  for (const call of calls) {
    const error = validateCall(call, programId);
    if (error) return { ok: false, error };
  }
  return { ok: true, calls: calls.length };
}

/**
 * True when the request was made by a page of this site. A browser sets Origin
 * on every POST and a page cannot forge it, so this keeps other websites from
 * using the proxy. A script can send any Origin it likes: the rate limit, not
 * this, is what bounds a script.
 */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Calls one address may make through the proxy per minute. */
export const RATE_LIMIT_PER_MINUTE = 240;

/** The slice of a Redis client the limiter needs. */
export interface RateLimitStore {
  incrby(key: string, amount: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

/**
 * Counts `calls` against `ip` for the current minute and says whether it is
 * still under the limit. With no store (local dev), or a store that fails,
 * the call is let through: a Redis outage should not stop anyone staking.
 */
export async function underRateLimit(
  store: RateLimitStore | null,
  ip: string,
  calls: number,
  now: number = Date.now(),
): Promise<boolean> {
  if (!store) return true;
  const key = `rpc-proxy:${ip}:${Math.floor(now / 60_000)}`;
  try {
    const used = await store.incrby(key, calls);
    if (used === calls) await store.expire(key, 120);
    return used <= RATE_LIMIT_PER_MINUTE;
  } catch {
    return true;
  }
}
