import { ChevronRight } from "lucide-react";
import { readTool, ToolStatus, type ToolPart } from "@/components/chat/tool-status";

const LOOKUPS: Record<string, [running: string, noun: string]> = {
  "tool-getSupportTickets": ["Loading support tickets", "support tickets"],
  "tool-getReturnsHistory": ["Loading returns", "returns"],
  "tool-getInventoryStock": ["Loading inventory", "stock entries"],
  "tool-getSalesAnalytics": ["Loading sales", "products with sales data"],
};

interface LookupResult {
  rowCount: number;
  possiblyTruncated: boolean;
  meta: { from?: string; to?: string };
}

export function renderAdminTool(part: ToolPart) {
  if (part.type === "tool-bash") return <CommandActivity part={part} />;
  if (part.type in LOOKUPS) return <Lookup part={part} />;

  const result = readTool<Record<string, unknown>>(part);
  const [running, done] =
    part.type === "tool-saveMemory"
      ? ["Saving to memory", `Remembered: ${result.state === "done" ? result.data.memory : ""}`]
      : part.type === "tool-searchProducts"
        ? ["Searching the catalog", "Searched the catalog"]
        : ["Loading categories", "Loaded categories"];
  if (result.state === "running") return <ToolStatus running label={running} />;
  if (result.state === "failed") return <ToolStatus failed label={result.error} />;
  return <ToolStatus label={done} />;
}

function Lookup({ part }: { part: ToolPart }) {
  const [running, noun] = LOOKUPS[part.type];
  const result = readTool<LookupResult>(part);
  if (result.state === "running") return <ToolStatus running label={running} />;
  if (result.state === "failed") {
    return <ToolStatus failed label={result.error} />;
  }
  const { rowCount, possiblyTruncated, meta } = result.data;
  const range =
    meta.from && meta.to
      ? `, ${meta.from.slice(0, 10)} to ${meta.to.slice(0, 10)}`
      : "";
  return (
    <ToolStatus
      label={`Loaded ${rowCount} ${noun}${range}${possiblyTruncated ? " (limit reached)" : ""}`}
    />
  );
}

interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function CommandActivity({ part }: { part: ToolPart }) {
  const input = (part.input ?? {}) as { description?: string; command?: string };
  const result = readTool<CommandResult>(part);
  const running = result.state === "running";
  const failed =
    result.state === "failed" ||
    (result.state === "done" && result.data.exitCode !== 0);
  const title = input.description ?? "Running a command";

  return (
    <ToolStatus
      running={running}
      failed={failed}
      label={failed ? `${title} (failed)` : title}
    >
      {input.command && (
        <details className="group mt-1 ml-6">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs hover:text-foreground">
            <ChevronRight
              className="size-3 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            {running ? "Show command" : "Show command and output"}
          </summary>
          <Block label="Command" text={input.command} />
          {result.state === "failed" && <Block label="Error" text={result.error} />}
          {result.state === "done" && (
            <>
              {result.data.stdout && <Block label="Output" text={result.data.stdout} />}
              {result.data.stderr && <Block label="Errors" text={result.data.stderr} />}
              {result.data.exitCode !== 0 && (
                <p className="mt-1 text-xs">Exit code {result.data.exitCode}</p>
              )}
            </>
          )}
        </details>
      )}
    </ToolStatus>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-medium">{label}</p>
      <pre
        tabIndex={0}
        aria-label={label}
        className="mt-1 max-h-64 overflow-auto rounded-md border border-border bg-secondary p-2 text-xs text-foreground"
      >
        {text}
      </pre>
    </div>
  );
}
