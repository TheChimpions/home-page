import { Connection } from "@solana/web3.js";
import { IS_DEVNET } from "./cluster";

/**
 * The Helius RPC URL, key included. Server only: HELIUS_API_KEY has no
 * NEXT_PUBLIC_ prefix, so Next never puts it in the browser bundle, and a
 * client component that reaches this gets the error below, not the key.
 * The browser talks to /api/rpc (see rpc-proxy.ts), which calls this.
 */
export function heliusRpcUrl(): string {
  const key = process.env.HELIUS_API_KEY;
  if (!key) throw new Error("HELIUS_API_KEY is not configured");
  return `https://${IS_DEVNET ? "devnet" : "mainnet"}.helius-rpc.com/?api-key=${key}`;
}

let serverConnection: Connection | null = null;

/** The server's own connection to Helius. Never import this from a component. */
export function getServerConnection(): Connection {
  serverConnection ??= new Connection(heliusRpcUrl(), {
    commitment: "confirmed",
  });
  return serverConnection;
}
