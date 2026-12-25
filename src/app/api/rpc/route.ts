import { NextRequest, NextResponse } from "next/server";
import { CHIMP_SWAP_PROGRAM_ID } from "@/lib/chimp-swap/constants";
import { getRedis } from "@/lib/enrichment-cache";
import {
  MAX_BODY_BYTES,
  isSameOrigin,
  underRateLimit,
  validateRpcPayload,
} from "@/lib/rpc-proxy";
import { heliusRpcUrl } from "@/lib/server-connection";

export const dynamic = "force-dynamic";

const headers = { "cache-control": "no-store" };

function refuse(status: number, message: string) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32600, message } },
    { status, headers },
  );
}

/**
 * Solana RPC for the browser. The provider key stays on the server: a page of
 * this site posts its JSON-RPC call here and this forwards it. See rpc-proxy.ts
 * for what is forwarded and why.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers.get("origin"), request.headers.get("host"))) {
    return refuse(403, "Forbidden");
  }

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return refuse(413, "Request too large");

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return refuse(400, "Not JSON");
  }

  const checked = validateRpcPayload(payload, CHIMP_SWAP_PROGRAM_ID.toBase58());
  if (!checked.ok) return refuse(403, checked.error);

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  if (!(await underRateLimit(getRedis(), ip, checked.calls))) {
    return refuse(429, "Too many requests");
  }

  try {
    const upstream = await fetch(heliusRpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: { ...headers, "content-type": "application/json" },
    });
  } catch (error) {
    // The message, never the error itself: a fetch error can carry the URL,
    // and the URL carries the key.
    console.error(
      "RPC proxy: upstream request failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return refuse(502, "RPC provider unavailable");
  }
}
