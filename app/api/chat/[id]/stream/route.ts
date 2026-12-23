import { resumeChat, stopChat } from "@/lib/chat-api";
import { chatFlow } from "@/lib/workflows/chat-flow";

type Context = { params: Promise<{ id: string }> };

/** Reconnect to a running or finished answer. */
export async function GET(request: Request, { params }: Context) {
  return resumeChat(request, (await params).id, chatFlow);
}

/** Stop the answer. A return that was already filed keeps running. */
export async function DELETE(_request: Request, { params }: Context) {
  return stopChat((await params).id, chatFlow);
}
