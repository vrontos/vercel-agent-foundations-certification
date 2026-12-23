import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import {
  SHOPPING_INSTRUCTIONS,
  SHOPPING_MAX_STEPS,
  SHOPPING_MODEL,
} from "@/lib/agent";
import { shoppingTools } from "@/lib/tools";

/**
 * One turn of the shopping chat. Model calls and tools are durable steps, and
 * the output goes to the run's stored stream, so a browser can reconnect to it.
 */
export async function chatFlow(messages: UIMessage[]) {
  "use workflow";

  const agent = new WorkflowAgent({
    model: SHOPPING_MODEL,
    instructions: SHOPPING_INSTRUCTIONS,
    tools: shoppingTools,
    includeMessagesInToolExecution: false,
  });

  await agent.stream({
    messages: await convertToModelMessages(messages, {
      ignoreIncompleteToolCalls: true,
    }),
    writable: getWritable<ModelCallStreamPart>(),
    stopWhen: isStepCount(SHOPPING_MAX_STEPS),
  });
}
