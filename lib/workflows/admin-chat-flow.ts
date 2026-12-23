import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import { adminTools, loadMemories } from "@/lib/admin-tools";
import { ADMIN_INSTRUCTIONS, ADMIN_MAX_STEPS, ADMIN_MODEL } from "@/lib/agent";

/**
 * One turn of the admin chat. Same durable setup as the shopping chat, but with
 * its own agent, tools and memory.
 */
export async function adminChatFlow(messages: UIMessage[]) {
  "use workflow";

  const memories = await loadMemories();
  // Inside a workflow, Date is replayed, so a resumed run sees the same day.
  const now = new Date();
  const today = isoDay(now);
  const monday = isoDay(
    new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * DAY_MS),
  );

  const agent = new WorkflowAgent({
    model: ADMIN_MODEL,
    instructions: [
      ADMIN_INSTRUCTIONS,
      `## Today\n${today} (UTC). "This week" is ${monday} to ${today}.`,
      `## Saved memories\n${memories || "None yet."}`,
    ].join("\n\n"),
    tools: adminTools,
    includeMessagesInToolExecution: false,
  });

  await agent.stream({
    messages: await convertToModelMessages(messages, {
      ignoreIncompleteToolCalls: true,
    }),
    writable: getWritable<ModelCallStreamPart>(),
    stopWhen: isStepCount(ADMIN_MAX_STEPS),
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}
