import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { getSupabaseServerClient } from "./supabase-server";
import { DEFAULT_MODEL, getAnthropicClient } from "./anthropic";
import { sendMessage, splitMessage } from "./telegram";
import {
  createDraftPost,
  getDraftPost,
  listCompetitors,
  listPendingDrafts,
  scheduleDraftPost,
  updateDraftPostStatus,
} from "./competitor-actions";
import { ownChannelHandle, runComparisonAndNotify } from "./competitor-analysis";

const TIMEZONE = process.env.SCHEDULE_TIMEZONE || "Asia/Tashkent";

function formatDateTime(date: Date) {
  return date.toLocaleString("ru-RU", { timeZone: TIMEZONE, dateStyle: "medium", timeStyle: "short" });
}

export interface SmmMessage {
  role: "user" | "assistant";
  content: string;
}

export async function listSmmMessages(chatId: number, limit = 40): Promise<SmmMessage[]> {
  const supabase = getSupabaseServerClient();
  // Нужны последние `limit` сообщений, а не первые — иначе разговор длиннее
  // лимита "застревает" на старых сообщениях и перестаёт кончаться на
  // пользовательском сообщении (Anthropic API это запрещает).
  const { data, error } = await supabase
    .from("smm_messages")
    .select("role, content")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).reverse();
}

async function addSmmMessage(chatId: number, role: "user" | "assistant", content: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("smm_messages").insert({ chat_id: chatId, role, content });
  if (error) throw error;
}

async function generatePostOnTopic(topic: string): Promise<string> {
  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: `Напиши пост для Telegram-канала на тему: "${topic}". Живой, вовлекающий стиль, без лишней воды, готовый к публикации текст, без пометок вроде "Черновик:" или кавычек вокруг всего текста.`,
      },
    ],
  });
  return res.content
    .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

const TOOLS: Anthropic.Tool[] = [
  {
    name: "create_draft_post",
    description:
      "Сгенерировать черновик поста на заданную тему и отправить владельцу в Telegram на утверждение (с кнопками одобрить/отклонить). Не публикует сразу.",
    input_schema: {
      type: "object",
      properties: { topic: { type: "string", description: "Тема или бриф для поста" } },
      required: ["topic"],
    },
  },
  {
    name: "publish_text",
    description: "Опубликовать переданный текст напрямую в канал владельца прямо сейчас, без утверждения.",
    input_schema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
  },
  {
    name: "publish_draft",
    description: "Опубликовать уже существующий черновик поста в канал: по id, или 'latest' для последнего ожидающего.",
    input_schema: {
      type: "object",
      properties: { draft_id: { type: "string" } },
      required: ["draft_id"],
    },
  },
  {
    name: "list_pending_drafts",
    description: "Показать черновики, которые ещё ждут решения владельца (id и короткое превью текста).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_draft_post",
    description: "Показать ПОЛНЫЙ текст конкретного черновика целиком (не превью), по id или 'latest' для последнего в ожидании.",
    input_schema: {
      type: "object",
      properties: { draft_id: { type: "string", description: "id черновика, или 'latest'" } },
      required: ["draft_id"],
    },
  },
  {
    name: "run_competitor_comparison",
    description: "Запустить полное сравнение канала с отслеживаемыми конкурентами и сгенерировать 3 черновика поста.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "list_competitors",
    description: "Показать список отслеживаемых конкурентов по платформам.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "schedule_new_post",
    description:
      "Сгенерировать пост на тему и запланировать его автопубликацию в канал на конкретное время — сработает само, даже после конца этого чата.",
    input_schema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Тема или бриф для поста" },
        publish_at: {
          type: "string",
          description: "Время публикации в ISO 8601 со смещением таймзоны, например 2026-07-11T20:42:00+05:00",
        },
      },
      required: ["topic", "publish_at"],
    },
  },
  {
    name: "schedule_existing_draft",
    description: "Запланировать автопубликацию уже существующего черновика на конкретное время.",
    input_schema: {
      type: "object",
      properties: {
        draft_id: { type: "string", description: "id черновика, или 'latest' для последнего ожидающего" },
        publish_at: {
          type: "string",
          description: "Время публикации в ISO 8601 со смещением таймзоны, например 2026-07-11T22:00:00+05:00",
        },
      },
      required: ["draft_id", "publish_at"],
    },
  },
];

async function executeTool(chatId: number, name: string, input: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "create_draft_post": {
      const topic = String(input.topic ?? "").trim();
      if (!topic) return "Не указана тема поста.";
      const text = await generatePostOnTopic(topic);
      const draft = await createDraftPost(text);
      await sendMessage(chatId, `📝 <b>Черновик</b>\n\n${text}`, [
        [
          { text: "✅ Опубликовать в канал", callback_data: `draftpub:${draft.id}` },
          { text: "❌ Отклонить", callback_data: `draftrej:${draft.id}` },
        ],
      ]);
      return `Черновик создан и отправлен владельцу на утверждение (id: ${draft.id}).`;
    }
    case "publish_text": {
      const text = String(input.text ?? "").trim();
      if (!text) return "Пустой текст, нечего публиковать.";
      const sent = await sendMessage(`@${ownChannelHandle()}`, text);
      return sent ? "Опубликовано в канал." : "Не удалось опубликовать — проверь, что бот админ канала с правом постить.";
    }
    case "publish_draft": {
      let draftId = String(input.draft_id ?? "");
      if (draftId === "latest") {
        const pending = await listPendingDrafts(1);
        if (!pending[0]) return "Нет черновиков в ожидании.";
        draftId = pending[0].id;
      }
      const draft = await getDraftPost(draftId);
      if (!draft) return "Черновик не найден.";
      const sent = await sendMessage(`@${ownChannelHandle()}`, draft.text);
      if (!sent) return "Не удалось опубликовать.";
      await updateDraftPostStatus(draft.id, "published", sent.message_id);
      return "Черновик опубликован в канал.";
    }
    case "list_pending_drafts": {
      const pending = await listPendingDrafts();
      if (pending.length === 0) return "Черновиков в ожидании нет.";
      return pending.map((d) => `${d.id}: ${d.text.slice(0, 80)}`).join("\n");
    }
    case "get_draft_post": {
      let draftId = String(input.draft_id ?? "");
      if (draftId === "latest") {
        const pending = await listPendingDrafts(1);
        if (!pending[0]) return "Нет черновиков в ожидании.";
        draftId = pending[0].id;
      }
      const draft = await getDraftPost(draftId);
      if (!draft) return "Черновик не найден.";
      const scheduledNote = draft.scheduled_at ? `\nЗапланирован на: ${draft.scheduled_at}` : "";
      return `Статус: ${draft.status}${scheduledNote}\n\nПолный текст:\n${draft.text}`;
    }
    case "run_competitor_comparison": {
      // Сравнение (MTProto + несколько вызовов Claude) может занять дольше,
      // чем остаётся в бюджете запроса внутри цикла инструментов агента —
      // запускаем в фоне через after(), а не ждём здесь, чтобы не словить таймаут.
      after(() => runComparisonAndNotify(chatId));
      return "Сравнение запущено в фоне, результаты и черновики придут отдельными сообщениями через пару минут.";
    }
    case "list_competitors": {
      const competitors = await listCompetitors();
      if (competitors.length === 0) return "Конкуренты не добавлены.";
      return competitors.map((c) => `${c.platform}: ${c.label || c.handle}`).join("\n");
    }
    case "schedule_new_post": {
      const topic = String(input.topic ?? "").trim();
      const publishAt = new Date(String(input.publish_at ?? ""));
      if (!topic) return "Не указана тема поста.";
      if (isNaN(publishAt.getTime())) return "Не удалось разобрать время публикации.";
      const text = await generatePostOnTopic(topic);
      const draft = await createDraftPost(text);
      await scheduleDraftPost(draft.id, publishAt);
      await sendMessage(chatId, `⏰ Запланировано на ${formatDateTime(publishAt)}:\n\n${text}`, [
        [{ text: "❌ Отменить публикацию", callback_data: `schedcancel:${draft.id}` }],
      ]);
      return `Пост запланирован на ${publishAt.toISOString()} (id: ${draft.id}). Опубликуется автоматически, даже после конца чата.`;
    }
    case "schedule_existing_draft": {
      let draftId = String(input.draft_id ?? "");
      const publishAt = new Date(String(input.publish_at ?? ""));
      if (isNaN(publishAt.getTime())) return "Не удалось разобрать время публикации.";
      if (draftId === "latest") {
        const pending = await listPendingDrafts(1);
        if (!pending[0]) return "Нет черновиков в ожидании.";
        draftId = pending[0].id;
      }
      const draft = await getDraftPost(draftId);
      if (!draft) return "Черновик не найден.";
      await scheduleDraftPost(draft.id, publishAt);
      await sendMessage(chatId, `⏰ Черновик запланирован на ${formatDateTime(publishAt)}.`, [
        [{ text: "❌ Отменить публикацию", callback_data: `schedcancel:${draft.id}` }],
      ]);
      return `Черновик запланирован на ${publishAt.toISOString()}.`;
    }
    default:
      return "Неизвестный инструмент.";
  }
}

export async function handleSmmTurn(chatId: number, userText: string) {
  await addSmmMessage(chatId, "user", userText);
  const history = await listSmmMessages(chatId, 40);

  let channelNote = "";
  try {
    channelNote = `Твой канал: @${ownChannelHandle()}.`;
  } catch {
    channelNote = "Канал владельца ещё не настроен (TELEGRAM_OWN_CHANNEL) — публикация недоступна, пока это не исправят.";
  }

  const now = new Date();
  const nowNote = `Сейчас: ${now.toLocaleString("ru-RU", { timeZone: TIMEZONE, dateStyle: "full", timeStyle: "short" })} (таймзона ${TIMEZONE}).`;

  const systemPrompt = `Ты — опытный SMM-специалист, консультируешь владельца Telegram-канала и ведёшь его контент. ${channelNote} ${nowNote}

У тебя есть инструменты: создать черновик поста на тему (уходит владельцу на утверждение с кнопками),
опубликовать конкретный текст напрямую в канал, опубликовать уже существующий черновик, посмотреть черновики
в ожидании (только короткое превью), показать ПОЛНЫЙ текст конкретного черновика целиком (get_draft_post),
запустить сравнение канала с конкурентами (с генерацией черновиков), посмотреть список конкурентов,
запланировать автопубликацию нового или существующего поста на конкретное время (сработает само, даже после
конца этого разговора).

Общайся на русском, по-деловому и дружелюбно, предлагай конкретные идеи. Когда владелец просит придумать/написать
пост — используй create_draft_post, не печатай текст поста прямо в чат. Публикуй (publish_text/publish_draft)
только по явной просьбе опубликовать/загрузить/выложить в канал — без явной просьбы ничего не публикуй. Когда
владелец называет конкретное время публикации ("в 20:42", "завтра в 9 утра") — используй schedule_new_post или
schedule_existing_draft вместо немедленной публикации, вычисляя ISO-время от текущего момента выше. Когда владелец
просит показать/прочитать черновик целиком — используй get_draft_post, list_pending_drafts даёт только превью.`;

  const anthropic = getAnthropicClient();
  const messages: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));

  for (let round = 0; round < 5; round++) {
    const res = await anthropic.messages.create({
      model: DEFAULT_MODEL,
      max_tokens: 2048,
      system: systemPrompt,
      tools: TOOLS,
      messages,
    });

    const textParts = res.content
      .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
      .map((block) => block.text)
      .join("\n")
      .trim();

    if (textParts) {
      await addSmmMessage(chatId, "assistant", textParts);
      for (const chunk of splitMessage(textParts)) {
        await sendMessage(chatId, chunk);
      }
    }

    const toolUses = res.content.filter(
      (block): block is Extract<typeof block, { type: "tool_use" }> => block.type === "tool_use"
    );
    if (toolUses.length === 0 || res.stop_reason !== "tool_use") break;

    messages.push({ role: "assistant", content: res.content });
    const toolResultBlocks: Anthropic.ToolResultBlockParam[] = [];
    for (const toolUse of toolUses) {
      let result: string;
      try {
        result = await executeTool(chatId, toolUse.name, (toolUse.input as Record<string, unknown>) ?? {});
      } catch (err) {
        console.error(`Ошибка инструмента ${toolUse.name}:`, err);
        result = "Инструмент завершился с ошибкой.";
      }
      toolResultBlocks.push({ type: "tool_result", tool_use_id: toolUse.id, content: result });
    }
    messages.push({ role: "user", content: toolResultBlocks });
  }
}
