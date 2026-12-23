"use client";

import { X } from "lucide-react";
import { AgentChat } from "@/components/agent-chat";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";

export function AgentSidebar() {
  const { toggleSidebar } = useSidebar();
  return (
    <Sidebar side="right" collapsible="offcanvas">
      <SidebarHeader>
        <div className="flex items-center justify-between px-2 py-1.5 text-sm font-semibold">
          Ship It Shop Agent
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Close agent panel"
            onClick={toggleSidebar}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden p-0">
        <AgentChat />
      </SidebarContent>
    </Sidebar>
  );
}
