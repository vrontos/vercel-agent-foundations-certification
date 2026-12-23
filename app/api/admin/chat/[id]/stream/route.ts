import { isAdmin, unauthorized } from "@/lib/admin-session";
import { resumeChat, stopChat } from "@/lib/chat-api";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  if (!(await isAdmin())) return unauthorized();
  return resumeChat(request, (await params).id, adminChatFlow);
}

export async function DELETE(_request: Request, { params }: Context) {
  if (!(await isAdmin())) return unauthorized();
  return stopChat((await params).id, adminChatFlow);
}
