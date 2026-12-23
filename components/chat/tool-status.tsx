import { AlertCircle, Check } from "lucide-react";
import type { ReactNode } from "react";
import { Spinner } from "@/components/ui/spinner";

/** The parts of an AI SDK tool call that the chat components use. */
export interface ToolPart {
  type: `tool-${string}`;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

/** Reads a tool call as one of three things the person needs to know. */
export function readTool<T>(
  part: ToolPart,
):
  | { state: "running" }
  | { state: "failed"; error: string }
  | { state: "done"; data: T } {
  if (part.state === "output-error" || part.state === "output-denied") {
    return { state: "failed", error: "This step did not work." };
  }
  if (part.state !== "output-available") return { state: "running" };
  const output = part.output as T | { error: string };
  if (output && typeof output === "object" && "error" in output) {
    return { state: "failed", error: String(output.error) };
  }
  return { state: "done", data: output as T };
}

export function ToolStatus({
  label,
  running = false,
  failed = false,
  children,
}: {
  label: string;
  running?: boolean;
  failed?: boolean;
  children?: ReactNode;
}) {
  return (
    <div role="status" className="text-sm text-muted-foreground">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0" aria-hidden="true">
          {running ? (
            <Spinner className="size-4" />
          ) : failed ? (
            <AlertCircle className="size-4 text-destructive" />
          ) : (
            <Check className="size-4" />
          )}
        </span>
        <span className="min-w-0 break-words">
          {label}
          {running && "…"}
        </span>
      </div>
      {children}
    </div>
  );
}
