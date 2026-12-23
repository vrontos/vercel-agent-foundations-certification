import { Sandbox } from "@vercel/sandbox";

/**
 * One named, persistent sandbox for the admin agent. When it goes idle, its
 * files are snapshotted, and the next call resumes them. Computation and
 * memory share it. Local development uses its own, so tests do not end up in
 * production memory.
 */
const SANDBOX_NAME = `ship-it-shop-admin-${process.env.VERCEL_ENV ?? "local"}`;

export const WORKDIR = "/vercel/sandbox";
export const MEMORY_FILE = `${WORKDIR}/memories.md`;

export async function getAdminSandbox(): Promise<Sandbox> {
  return Sandbox.getOrCreate({
    name: SANDBOX_NAME,
    persistent: true,
    timeout: 10 * 60 * 1000,
    // 0 = keep the snapshot, so memory does not expire.
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 1 },
    // Commands only need the files we write. No internet means store data
    // cannot be sent anywhere.
    networkPolicy: "deny-all",
  });
}
