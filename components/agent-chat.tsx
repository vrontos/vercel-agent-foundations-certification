"use client";

import { ChatPanel } from "@/components/chat/chat-panel";
import { renderShoppingTool } from "@/components/chat/shopping-tools";

const SUGGESTIONS = [
  "Show me your hoodies",
  "What can I get for under $20?",
  "I want to return an order",
];

export function AgentChat() {
  return (
    <ChatPanel
      api="/api/chat"
      storageKey="shop-chat"
      placeholder="Ask about products or returns"
      emptyTitle="How can I help?"
      emptyDescription="Find products, check stock, or return an order."
      suggestions={SUGGESTIONS}
      renderTool={renderShoppingTool}
    />
  );
}
