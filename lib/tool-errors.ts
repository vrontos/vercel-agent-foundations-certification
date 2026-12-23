import { getStepMetadata } from "workflow";
import { ApiRequestError } from "@/lib/api";

export interface ToolError {
  error: string;
}

/**
 * Runs a store API call inside a workflow step and sorts failures into two kinds:
 *
 * - Permanent (4xx: unknown product, bad filter): returned as `{ error }`, so
 *   the agent can explain it. Retrying would not help.
 * - Transient (network, 429, 5xx): rethrown, so the workflow retries the step.
 *   On the last attempt it is returned as `{ error }` instead, so the chat
 *   gets an honest answer rather than a crashed run.
 */
export async function withToolErrors<T>(
  fn: () => Promise<T>,
): Promise<T | ToolError> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiRequestError && isPermanent(err)) {
      return { error: err.message };
    }
    const { attempt, maxAttempts } = getStepMetadata();
    if (attempt < maxAttempts) throw err;
    console.error("[tool] giving up after retries:", err);
    return {
      error: "The store service is not responding right now. Please try again.",
    };
  }
}

export function isPermanent(err: ApiRequestError): boolean {
  return err.status >= 400 && err.status < 500 && err.status !== 429;
}
