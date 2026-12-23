import { startChat } from "@/lib/chat-api";
import { chatFlow } from "@/lib/workflows/chat-flow";

export async function POST(request: Request) {
  return startChat(request, "shop", chatFlow);
}
