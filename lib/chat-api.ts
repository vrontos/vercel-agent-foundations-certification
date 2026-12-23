/**
 * Shared HTTP plumbing for both chats: start a run, reconnect to it, stop it.
 * Each route passes its own workflow, and a run can only be opened through the
 * chat it belongs to.
 */
import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import {
  createUIMessageStreamResponse,
  safeValidateUIMessages,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { getRun, start, type Run } from "workflow/api";
import { HookConflictError, WorkflowRunCancelledError } from "workflow/errors";
import { z } from "zod";

type ChatWorkflow = (messages: UIMessage[]) => Promise<void>;

const MAX_BODY_CHARS = 1_000_000;
const MAX_MESSAGES = 100;
const MAX_USER_CHARS = 4_000;

const bodySchema = z.object({
  /** Same key = same turn. Sending it twice returns the run already working on it. */
  turnId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/),
  messages: z.array(z.unknown()).min(1).max(MAX_MESSAGES),
});

const fail = (status: number, message: string) =>
  new Response(message, { status });

export async function startChat(
  request: Request,
  name: string,
  workflow: ChatWorkflow,
) {
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) {
    return fail(413, "This conversation is too long. Please start a new chat.");
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail(400, "Invalid request.");
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return fail(400, "Invalid request.");

  const validated = await safeValidateUIMessages({
    messages: body.data.messages,
  });
  if (!validated.success) return fail(400, "Invalid messages.");
  const messages = validated.data;

  // The browser sends the history, so do not let it add system instructions.
  if (messages.some((m) => m.role === "system")) {
    return fail(400, "Invalid messages.");
  }
  const last = messages[messages.length - 1];
  const userText = last.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("");
  if (last.role !== "user" || !userText.trim()) {
    return fail(400, "Please enter a message.");
  }
  if (userText.length > MAX_USER_CHARS) {
    return fail(413, "This message is too long.");
  }

  let runId: string;
  try {
    const run = await start(workflow, [messages], {
      hook: { token: `${name}:${body.data.turnId}`, minRetention: "1h" },
    });
    runId = run.runId;
  } catch (err) {
    if (!HookConflictError.is(err) || !err.conflictingRunId) throw err;
    runId = err.conflictingRunId;
  }
  return streamRun(runId, 0);
}

export async function resumeChat(
  request: Request,
  runId: string,
  workflow: ChatWorkflow,
) {
  const startIndex = Number(
    new URL(request.url).searchParams.get("startIndex") ?? "0",
  );
  if (!Number.isSafeInteger(startIndex) || startIndex < 0) {
    return fail(400, "Invalid startIndex.");
  }
  if (!(await belongsTo(runId, workflow))) return fail(404, "Chat not found.");
  return streamRun(runId, startIndex);
}

export async function stopChat(runId: string, workflow: ChatWorkflow) {
  if (!(await belongsTo(runId, workflow))) return fail(404, "Chat not found.");
  const run = getRun(runId);
  const status = await run.status;
  if (status === "pending" || status === "running") await run.cancel();
  return new Response(null, { status: 204 });
}

function streamRun(runId: string, uiStartIndex: number) {
  // The stored stream holds raw model output, while the browser counts UI
  // chunks. So read from the start and let the transform skip what was sent.
  const run = getRun(runId);
  const stream = run
    .getReadable({ startIndex: 0 })
    .pipeThrough(createModelCallToUIChunkTransform({ uiStartIndex }))
    .pipeThrough(reportFailure(run));
  return createUIMessageStreamResponse({
    stream,
    headers: { "x-workflow-run-id": runId },
  });
}

/**
 * A failed run also ends its stream normally, which would look like an empty
 * answer. So check the outcome before telling the browser it is finished. The
 * cause stays in the server logs.
 */
function reportFailure(run: Run<unknown>) {
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    async transform(chunk, controller) {
      if (chunk.type === "finish") {
        try {
          await run.returnValue;
        } catch (err) {
          if (!WorkflowRunCancelledError.is(err)) {
            controller.enqueue({
              type: "error",
              errorText: "The answer could not be finished.",
            });
          }
        }
      }
      controller.enqueue(chunk);
    },
  });
}

/** Without this check, an admin run could be read through the public chat route. */
async function belongsTo(runId: string, workflow: ChatWorkflow) {
  const expected = (workflow as { workflowId?: string }).workflowId;
  try {
    const run = getRun(runId);
    if (!(await run.exists)) return false;
    return Boolean(expected) && (await run.workflowName) === expected;
  } catch {
    return false;
  }
}
