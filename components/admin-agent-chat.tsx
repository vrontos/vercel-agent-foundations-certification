"use client";

import { renderAdminTool } from "@/components/chat/admin-tools";
import { ChatPanel } from "@/components/chat/chat-panel";

const SUGGESTIONS = [
  "Which products have the highest return rate?",
  "Which top sellers are low on stock?",
  "Summarize this week's revenue",
  "Show open urgent support tickets",
];

export function AdminAgentChat() {
  return (
    <ChatPanel
      api="/api/admin/chat"
      storageKey="admin-chat"
      placeholder="Ask about sales, stock, returns or tickets"
      emptyTitle="What do you want to look into?"
      emptyDescription="I read store data and calculate, but I cannot change anything."
      suggestions={SUGGESTIONS}
      renderTool={renderAdminTool}
    />
  );
}
