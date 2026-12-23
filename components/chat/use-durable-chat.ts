"use client";

import { useChat } from "@ai-sdk/react";
import { WorkflowChatTransport } from "@ai-sdk/workflow/client";
import type { UIMessage } from "ai";
import { useCallback, useEffect, useMemo, useRef } from "react";

/**
 * What survives a page refresh. While an answer is being written, only the
 * messages up to the customer's question are stored, together with the run
 * that is answering. The answer itself is replayed from the run, which is what
 * prevents duplicate text.
 */
export interface StoredChat {
  id: string;
  messages: UIMessage[];
  /** Identifies the current turn, so sending it twice cannot start it twice. */
  turnId: string | null;
  runId: string | null;
}

const newId = () => crypto.randomUUID();

export const emptyChat = (): StoredChat => ({
  id: newId(),
  messages: [],
  turnId: null,
  runId: null,
});

export function loadChat(key: string): StoredChat {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) return JSON.parse(raw) as StoredChat;
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  return emptyChat();
}

export function storeChat(key: string, chat: StoredChat) {
  try {
    sessionStorage.setItem(key, JSON.stringify(chat));
  } catch {
    // Storage full or blocked: the chat still works, it just cannot be restored.
  }
}

export function useDurableChat(
  api: string,
  storageKey: string,
  initial: StoredChat,
) {
  const current = useRef<StoredChat>(initial);

  const save = useCallback(
    (patch: Partial<StoredChat>) => {
      current.current = { ...current.current, ...patch };
      storeChat(storageKey, current.current);
    },
    [storageKey],
  );

  const transport = useMemo(
    () =>
      new WorkflowChatTransport<UIMessage>({
        api,
        prepareSendMessagesRequest: ({ messages, api: url }) => {
          // Keep the turn ID when repeating an unanswered request.
          const turnId = current.current.turnId ?? newId();
          save({ messages, turnId, runId: null });
          return { api: url, body: { messages, turnId } };
        },
        onChatSendMessage: (response) => {
          save({ runId: response.headers.get("x-workflow-run-id") });
        },
        prepareReconnectToStreamRequest: () => ({
          api: `${api}/${encodeURIComponent(current.current.runId ?? "")}/stream`,
        }),
      }),
    [api, save],
  );

  const chat = useChat({
    id: initial.id,
    messages: initial.messages,
    transport,
    onFinish: ({ messages, isAbort, isError, isDisconnect }) => {
      // On errors keep the unanswered question, so "Try again" can resend it.
      // An abort means the panel was closed while the run continues, so keep
      // the run and reconnect when the panel opens again. `cancel` handles Stop.
      if (isAbort || isError || isDisconnect) return;
      save({ messages, turnId: null, runId: null });
    },
  });
  const { messages, resumeStream, regenerate, sendMessage, stop } = chat;
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // After a refresh: reconnect to the running answer. If the page was closed
  // before we learned the run ID, send the same turn again. The server then
  // returns the existing run.
  useEffect(() => {
    if (!initial.turnId) return;
    // Deferred, because React mounts twice in development and useChat stops
    // everything on the first unmount.
    const timer = setTimeout(() => {
      if (initial.runId) void resumeStream();
      else void regenerate();
    });
    return () => clearTimeout(timer);
  }, [initial, resumeStream, regenerate]);

  const send = useCallback(
    (text: string) => {
      save({ turnId: null, runId: null });
      void sendMessage({ text });
    },
    [save, sendMessage],
  );

  const retry = useCallback(() => {
    // A new turn ID, because the old turn may belong to a failed run.
    save({ turnId: null, runId: null });
    void regenerate();
  }, [save, regenerate]);

  const cancel = useCallback(() => {
    const { runId } = current.current;
    void stop();
    save({ messages: messagesRef.current, turnId: null, runId: null });
    if (runId) {
      void fetch(`${api}/${encodeURIComponent(runId)}/stream`, {
        method: "DELETE",
      }).catch(() => {});
    }
  }, [api, save, stop]);

  return { ...chat, send, retry, cancel };
}
