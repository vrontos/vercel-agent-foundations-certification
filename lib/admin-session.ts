import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, ADMIN_PASSWORD } from "@/lib/admin-auth";

/**
 * Checked inside every admin API route. `proxy.ts` only guards the /admin
 * pages, so without this anyone could call the admin agent directly.
 */
export async function isAdmin(): Promise<boolean> {
  return (await cookies()).get(ADMIN_COOKIE_NAME)?.value === ADMIN_PASSWORD;
}

export function unauthorized(): Response {
  return new Response("Please sign in again.", { status: 401 });
}
