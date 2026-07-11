"use client";

import { useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/lib/types";

interface AiChatPanelProps {
  contentItemId: string;
  initialMessages: ChatMessage[];
  open: boolean;
  onClose: () => void;
}

interface LocalMessage {
  role: "user" | "assistant";
  content: string;
}

export function AiChatPanel({ contentItemId, initialMessages, open, onClose }: AiChatPanelProps) {
  const [messages, setMessages] = useState<LocalMessage[]>(
    initialMessages.map((m) => ({ role: m.role, content: m.content }))
  );
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  function scrollToBottom() {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    });
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || sending) return;

    setMessages((prev) => [...prev, { role: "user", content: text }, { role: "assistant", content: "" }]);
    setInput("");
    setSending(true);
    scrollToBottom();

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content_item_id: contentItemId, message: text }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Ответ AI не получен");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          next[next.length - 1] = { ...last, content: last.content + chunk };
          return next;
        });
        scrollToBottom();
      }
    } catch {
      toast.error("Не удалось получить ответ от ИИ. Попробуйте ещё раз.");
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setSending(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[400px] flex-col border-l border-border bg-surface shadow-hover">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold text-foreground">✨ AI-помощник</h2>
        <button onClick={onClose} className="text-muted hover:text-foreground transition-colors" aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Спросите, как улучшить сценарий — например, «сделай интро короче» или «добавь призыв к действию в конце».
          </p>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={cn(
              "rounded-xl px-3 py-2 text-sm leading-relaxed max-w-[85%]",
              m.role === "user" ? "self-end bg-accent/5 text-foreground" : "self-start bg-stone-50 text-foreground"
            )}
          >
            {m.content || (sending && i === messages.length - 1 ? "…" : "")}
          </div>
        ))}
      </div>

      <div className="border-t border-border p-4">
        <div className="flex items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Напишите сообщение…"
            minRows={1}
            maxRows={6}
          />
          <Button onClick={handleSend} disabled={sending || !input.trim()} className="shrink-0">
            <Send size={15} />
          </Button>
        </div>
      </div>
    </div>
  );
}
