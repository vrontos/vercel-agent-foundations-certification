/**
 * Employee-only tools. Imported by the admin workflow and nothing else.
 *
 * Store access is read-only: these tools only call GET endpoints.
 *
 * Each step function must stand above its tool: the workflow compiler turns it
 * into a variable, which would still be undefined further up.
 */
import { tool } from "ai";
import { getStepMetadata } from "workflow";
import { z } from "zod";
import {
  getBackOfficeReturns,
  getBackOfficeSales,
  getBackOfficeStock,
  getBackOfficeSupportTickets,
} from "@/lib/api";
import { getAdminSandbox, MEMORY_FILE, WORKDIR } from "@/lib/sandbox";
import { withToolErrors } from "@/lib/tool-errors";
import { getAllCategories, searchProducts } from "@/lib/tools";

const PREVIEW_ROWS = 20;
const MAX_OUTPUT_CHARS = 12_000;
const COMMAND_TIMEOUT_MS = 60_000;
const MAX_MEMORY_CHARS = 20_000;

const dateField = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/, "Use YYYY-MM-DD")
    .optional()
    .describe(label);

const dateRange = {
  from: dateField("Start date, YYYY-MM-DD. Default: 30 days before `to`."),
  to: dateField("End date (inclusive), YYYY-MM-DD. Default: now."),
};

const limitField = z
  .number()
  .int()
  .min(1)
  .max(500)
  .default(100)
  .describe("Maximum rows. Use 500 when you need complete totals.");

/**
 * Saves the full result in the sandbox and gives the model a short preview.
 * The numbers reach Python exactly as the store sent them, without the model
 * retyping them.
 */
async function saveForAnalysis<T, M>(
  name: string,
  result: { data: T[]; meta: M },
  limit?: number,
) {
  // Short, so the model can type it without mistakes. A retried step keeps its
  // ID and overwrites its own file.
  const id = getStepMetadata().stepId.slice(-5).toLowerCase();
  const file = `${WORKDIR}/data/${name}-${id}.json`;
  const sandbox = await getAdminSandbox();
  await sandbox.writeFiles([{ path: file, content: JSON.stringify(result) }]);
  return {
    file,
    rowCount: result.data.length,
    possiblyTruncated: limit !== undefined && result.data.length >= limit,
    meta: result.meta,
    preview: result.data.slice(0, PREVIEW_ROWS),
    previewIsComplete: result.data.length <= PREVIEW_ROWS,
  };
}

const ticketsInput = z.object({
  ...dateRange,
  status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  category: z
    .enum([
      "shipping",
      "returns",
      "product_quality",
      "sizing",
      "billing",
      "payment",
      "account",
      "other",
    ])
    .optional(),
  assignee: z
    .string()
    .trim()
    .max(50)
    .optional()
    .describe("Staff username, e.g. 'alex'. Excludes unassigned tickets."),
  limit: limitField,
});

async function getSupportTicketsStep(input: z.infer<typeof ticketsInput>) {
  "use step";
  return withToolErrors(async () =>
    saveForAnalysis(
      "tickets",
      await getBackOfficeSupportTickets(input),
      input.limit,
    ),
  );
}

export const getSupportTickets = tool({
  description:
    "Support tickets in a date range, filtered by status, priority, category or assignee.",
  inputSchema: ticketsInput,
  execute: getSupportTicketsStep,
});

const returnsInput = z.object({
  ...dateRange,
  status: z.enum(["pending", "processing", "completed"]).optional(),
  decision: z
    .enum(["approved", "rejected", "needs_info"])
    .optional()
    .describe("Only completed returns have a decision."),
  limit: limitField,
});

async function getReturnsHistoryStep(input: z.infer<typeof returnsInput>) {
  "use step";
  return withToolErrors(async () =>
    saveForAnalysis("returns", await getBackOfficeReturns(input), input.limit),
  );
}

export const getReturnsHistory = tool({
  description:
    "Customer returns in a date range with items, reason, decision, refund amount (cents) and related order.",
  inputSchema: returnsInput,
  execute: getReturnsHistoryStep,
});

const stockInput = z.object({
  productIds: z
    .array(z.string().trim().min(1).max(100))
    .max(100)
    .optional()
    .describe("Only these product IDs. Omit for all products."),
  lowStock: z
    .boolean()
    .optional()
    .describe("true = only products with 1-5 units left."),
  inStock: z
    .boolean()
    .optional()
    .describe("true = only available products, false = only sold-out ones."),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(200).default(100),
});

async function getInventoryStockStep(input: z.infer<typeof stockInput>) {
  "use step";
  return withToolErrors(async () =>
    saveForAnalysis("stock", await getBackOfficeStock(input)),
  );
}

export const getInventoryStock = tool({
  description:
    "Current stock per product, lowest first. Paged: check meta.pagination.hasNextPage. Low stock (1-5) does not include sold-out products (0).",
  inputSchema: stockInput,
  execute: getInventoryStockStep,
});

const salesInput = z.object({
  ...dateRange,
  productId: z.string().trim().min(1).max(100).optional(),
});

async function getSalesAnalyticsStep(input: z.infer<typeof salesInput>) {
  "use step";
  return withToolErrors(async () =>
    saveForAnalysis("sales", await getBackOfficeSales(input)),
  );
}

export const getSalesAnalytics = tool({
  description:
    "Units sold, order count and revenue (cents) per product for a date range, best sellers first, with totals in meta.totals.",
  inputSchema: salesInput,
  execute: getSalesAnalyticsStep,
});

async function bashStep({ command }: { description: string; command: string }) {
  "use step";
  const sandbox = await getAdminSandbox();
  const result = await sandbox.runCommand({
    cmd: "bash",
    args: ["-c", command],
    cwd: WORKDIR,
    timeoutMs: COMMAND_TIMEOUT_MS,
  });
  const [stdout, stderr] = await Promise.all([
    result.stdout(),
    result.stderr(),
  ]);
  // A failing command is a normal result: the agent reads stderr and fixes it.
  // Only sandbox outages throw, and those are retried by the workflow.
  return {
    exitCode: result.exitCode,
    stdout: truncate(stdout),
    stderr: truncate(stderr),
  };
}

export const bash = tool({
  description: `Run a bash command in an isolated Linux sandbox without internet. python3 (standard library) is available. Back-office tools save their full results under ${WORKDIR}/data/.`,
  inputSchema: z.object({
    description: z
      .string()
      .max(120)
      .describe("What this does, for the employee, e.g. 'Compute return rates'."),
    command: z.string().min(1).max(20_000),
  }),
  execute: bashStep,
});

function truncate(text: string) {
  return text.length > MAX_OUTPUT_CHARS
    ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n[output shortened]`
    : text;
}

async function saveMemoryStep({ memory }: { memory: string }) {
  "use step";
  const line = `- ${memory.replace(/\s+/g, " ")}`;
  const sandbox = await getAdminSandbox();
  const current = await readMemoryFile(sandbox);
  // Also makes a retry of this step harmless.
  if (current.split("\n").includes(line)) return { saved: true, memory };
  if (current.length + line.length > MAX_MEMORY_CHARS) {
    return { error: "Memory is full. Old entries must be removed first." };
  }
  await sandbox.writeFiles([
    { path: MEMORY_FILE, content: `${current}${line}\n` },
  ]);
  return { saved: true, memory };
}

export const saveMemory = tool({
  description:
    "Remember a lasting employee preference, correction or business fact for future conversations.",
  inputSchema: z.object({
    memory: z
      .string()
      .trim()
      .min(3)
      .max(400)
      .describe("One short, self-contained sentence."),
  }),
  execute: saveMemoryStep,
});

/** Called by the workflow before the agent starts. Empty string = no memory yet. */
export async function loadMemories(): Promise<string> {
  "use step";
  return readMemoryFile(await getAdminSandbox());
}

async function readMemoryFile(
  sandbox: Awaited<ReturnType<typeof getAdminSandbox>>,
): Promise<string> {
  const buffer = await sandbox.readFileToBuffer({ path: MEMORY_FILE });
  return buffer ? buffer.toString("utf8") : "";
}

export const adminTools = {
  getSupportTickets,
  getReturnsHistory,
  getInventoryStock,
  getSalesAnalytics,
  searchProducts,
  getAllCategories,
  bash,
  saveMemory,
};
