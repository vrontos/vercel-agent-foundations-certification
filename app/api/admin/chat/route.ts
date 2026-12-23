import { isAdmin, unauthorized } from "@/lib/admin-session";
import { startChat } from "@/lib/chat-api";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

export async function POST(request: Request) {
  if (!(await isAdmin())) return unauthorized();
  return startChat(request, "admin", adminChatFlow);
}
