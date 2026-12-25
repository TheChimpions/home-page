import type { Connection } from "@solana/web3.js";

interface ConfirmOptions {
  /** From the blockhash the transaction was built on: past it, it cannot land. */
  lastValidBlockHeight?: number;
  timeoutMs?: number;
  intervalMs?: number;
  /** Replaced in tests. */
  sleep?: (ms: number) => Promise<void>;
}

type StatusConnection = Pick<Connection, "getSignatureStatuses" | "getBlockHeight">;

/**
 * Waits for a transaction to reach "confirmed" by asking for its status.
 *
 * `connection.confirmTransaction` listens on a websocket, and the browser's
 * RPC endpoint is an HTTP route of this site (/api/rpc) that has none, so the
 * status is polled instead. Throws when the transaction failed on chain, when
 * its blockhash expired before it landed, or when the wait runs out.
 */
export async function confirmSignature(
  connection: StatusConnection,
  signature: string,
  {
    lastValidBlockHeight,
    timeoutMs = 60_000,
    intervalMs = 1_500,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }: ConfirmOptions = {},
): Promise<void> {
  const attempts = Math.max(1, Math.ceil(timeoutMs / intervalMs));

  for (let attempt = 0; attempt < attempts; attempt++) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const status = value[0];

    if (status?.err) {
      throw new Error(
        `Transaction ${signature} failed: ${JSON.stringify(status.err)}`,
      );
    }
    if (
      status?.confirmationStatus === "confirmed" ||
      status?.confirmationStatus === "finalized"
    ) {
      return;
    }

    if (
      lastValidBlockHeight !== undefined &&
      !status &&
      (await connection.getBlockHeight("confirmed")) > lastValidBlockHeight
    ) {
      throw new Error(
        `Transaction ${signature} expired before it was confirmed`,
      );
    }

    await sleep(intervalMs);
  }

  throw new Error(
    `Transaction ${signature} was not confirmed in ${Math.round(timeoutMs / 1000)}s. It may still land: check it in an explorer before trying again`,
  );
}
