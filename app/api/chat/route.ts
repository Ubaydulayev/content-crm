import type { NextRequest } from "next/server";
import { DEFAULT_MODEL, getAnthropicClient } from "@/lib/anthropic";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const contentItemId = body?.content_item_id;
  const message = body?.message;

  if (typeof contentItemId !== "string" || !UUID_RE.test(contentItemId)) {
    return new Response("Некорректный content_item_id", { status: 400 });
  }
  if (typeof message !== "string" || !message.trim()) {
    return new Response("Пустое сообщение", { status: 400 });
  }

  const supabase = getSupabaseServerClient();

  const { data: item, error: itemError } = await supabase
    .from("content_items")
    .select("title, idea_notes, script_body")
    .eq("id", contentItemId)
    .maybeSingle();

  if (itemError || !item) {
    return new Response("Контент не найден", { status: 404 });
  }

  const { data: history, error: historyError } = await supabase
    .from("chat_messages")
    .select("role, content")
    .eq("content_item_id", contentItemId)
    .order("created_at", { ascending: true });

  if (historyError) {
    return new Response("Не удалось загрузить историю чата", { status: 500 });
  }

  const { error: insertUserError } = await supabase
    .from("chat_messages")
    .insert({ content_item_id: contentItemId, role: "user", content: message });

  if (insertUserError) {
    return new Response("Не удалось сохранить сообщение", { status: 500 });
  }

  const systemPrompt = `Ты — ассистент по редактированию сценариев для блогера/контент-мейкера. Вот текущие материалы, с которыми работает пользователь:

Название: ${item.title || "(без названия)"}
Заметки идеи: ${item.idea_notes || "(нет)"}

Текущий текст сценария:
"""
${item.script_body || "(сценарий пока пуст)"}
"""

Помогай улучшать структуру, вовлечённость, длину под платформу и т.д. Отвечай на русском, по делу, без лишней воды.`;

  const messages = [
    ...(history ?? []).map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content as string,
    })),
    { role: "user" as const, content: message },
  ];

  const anthropic = getAnthropicClient();
  const encoder = new TextEncoder();
  let assistantText = "";

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const claudeStream = anthropic.messages.stream({
          model: DEFAULT_MODEL,
          max_tokens: 2048,
          system: systemPrompt,
          messages,
        });

        claudeStream.on("text", (textDelta) => {
          assistantText += textDelta;
          controller.enqueue(encoder.encode(textDelta));
        });

        await claudeStream.finalMessage();

        await supabase.from("chat_messages").insert({
          content_item_id: contentItemId,
          role: "assistant",
          content: assistantText,
        });
      } catch (err) {
        console.error("Ошибка стрима Anthropic:", err);
        if (!assistantText) {
          const fallback = "Не удалось получить ответ от ИИ. Попробуйте ещё раз.";
          controller.enqueue(encoder.encode(fallback));
          await supabase.from("chat_messages").insert({
            content_item_id: contentItemId,
            role: "assistant",
            content: fallback,
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
