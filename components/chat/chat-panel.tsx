"use client";

import type { UIMessage } from "ai";
import { RotateCcw, SquarePen } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { ToolStatus, type ToolPart } from "@/components/chat/tool-status";
import {
  emptyChat,
  loadChat,
  storeChat,
  useDurableChat,
  type StoredChat,
} from "@/components/chat/use-durable-chat";
import { Button } from "@/components/ui/button";

export interface ChatPanelProps {
  api: string;
  storageKey: string;
  placeholder: string;
  emptyTitle: string;
  emptyDescription: string;
  suggestions: string[];
  /** Draws a tool call. Each chat brings its own components. */
  renderTool: (part: ToolPart) => ReactNode;
}

/** Loads the stored chat first: it only exists in the browser, not on the server. */
export function ChatPanel(props: ChatPanelProps) {
  const [stored, setStored] = useState<StoredChat | null>(null);
  const { storageKey } = props;

  useEffect(() => setStored(loadChat(storageKey)), [storageKey]);

  if (!stored) return null;
  return (
    <Chat
      key={stored.id}
      {...props}
      initial={stored}
      onNewChat={() => {
        const fresh = emptyChat();
        storeChat(storageKey, fresh);
        setStored(fresh);
      }}
    />
  );
}

function Chat({
  api,
  storageKey,
  placeholder,
  emptyTitle,
  emptyDescription,
  suggestions,
  renderTool,
  initial,
  onNewChat,
}: ChatPanelProps & { initial: StoredChat; onNewChat: () => void }) {
  const [input, setInput] = useState("");
  const { messages, status, error, send, retry, cancel } = useDurableChat(
    api,
    storageKey,
    initial,
  );
  const busy = status === "submitted" || status === "streaming";

  const submit = (text: string) => {
    if (busy || !text.trim()) return;
    send(text.trim());
    setInput("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="flex-1" aria-busy={busy}>
        <ConversationContent className="gap-6">
          {messages.length === 0 && (
            <ConversationEmptyState
              title={emptyTitle}
              description={emptyDescription}
            />
          )}
          {messages.map((message, i) => (
            <Message key={message.id} from={message.role}>
              <MessageContent
                className={message.role === "assistant" ? "w-full" : undefined}
              >
                <MessageParts
                  message={message}
                  active={busy && i === messages.length - 1}
                  renderTool={renderTool}
                />
              </MessageContent>
            </Message>
          ))}
          {busy && !isWriting(messages) && <ToolStatus running label="Thinking" />}
          {error && !busy && (
            <div
              role="alert"
              className="flex flex-col items-start gap-2 rounded-lg border border-destructive/40 p-3 text-sm"
            >
              <p>{errorText(error)}</p>
              <Button type="button" size="sm" variant="outline" onClick={retry}>
                <RotateCcw aria-hidden="true" />
                Try again
              </Button>
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton aria-label="Scroll to latest message" />
      </Conversation>

      <div className="flex flex-col gap-3 border-t p-3">
        {messages.length === 0 && (
          <Suggestions>
            {suggestions.map((s) => (
              <Suggestion key={s} suggestion={s} onClick={submit} />
            ))}
          </Suggestions>
        )}
        <PromptInput onSubmit={(message) => submit(message.text)}>
          <PromptInputBody>
            <PromptInputTextarea
              aria-label={placeholder}
              value={input}
              maxLength={4000}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder={placeholder}
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              {messages.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={onNewChat}
                >
                  <SquarePen aria-hidden="true" />
                  New chat
                </Button>
              )}
            </PromptInputTools>
            <PromptInputSubmit
              status={busy ? status : "ready"}
              onStop={cancel}
              disabled={!busy && !input.trim()}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

function MessageParts({
  message,
  active,
  renderTool,
}: {
  message: UIMessage;
  active: boolean;
  renderTool: ChatPanelProps["renderTool"];
}) {
  return message.parts.map((part, i) => {
    const key = `${message.id}-${i}`;
    if (part.type === "text") {
      if (!part.text) return null;
      // Show the customer's own words as typed, not as Markdown.
      return message.role === "user" ? (
        <p key={key} className="whitespace-pre-wrap break-words">
          {part.text}
        </p>
      ) : (
        <MessageResponse key={key}>{part.text}</MessageResponse>
      );
    }
    if (part.type.startsWith("tool-")) {
      const tool = part as ToolPart;
      if (!active && isRunning(tool)) {
        return <ToolStatus key={key} failed label="Stopped before it finished" />;
      }
      return <Fragment key={key}>{renderTool(tool)}</Fragment>;
    }
    return null;
  });
}

/** True while text or a tool call is visibly in progress. */
function isWriting(messages: UIMessage[]) {
  const last = messages[messages.length - 1];
  if (last?.role !== "assistant") return false;
  const part = last.parts[last.parts.length - 1];
  if (!part) return false;
  if (part.type === "text") return part.state === "streaming";
  if (!part.type.startsWith("tool-")) return false;
  return isRunning(part as ToolPart);
}

function isRunning({ state }: ToolPart) {
  return state === "input-streaming" || state === "input-available";
}

function errorText(error: Error) {
  if (/\b401\b/.test(error.message)) {
    return "Your session has expired. Please sign in again.";
  }
  if (/\b413\b/.test(error.message)) {
    return "This conversation is too long. Please start a new chat.";
  }
  return "Something went wrong and the answer could not be finished.";
}
