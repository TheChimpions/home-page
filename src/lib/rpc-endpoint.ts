/** Where the site proxies the browser's Solana RPC calls. */
export const RPC_PROXY_PATH = "/api/rpc";

/**
 * The RPC endpoint for the browser: this site's own proxy, so no provider key
 * is ever sent to a visitor. web3.js wants an absolute URL. While a client
 * component is rendered on the server there is no origin to build one from,
 * and no RPC call is made there either, so a placeholder stands in.
 */
export function clientRpcEndpoint(): string {
  const origin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;
  return `${origin}${RPC_PROXY_PATH}`;
}
