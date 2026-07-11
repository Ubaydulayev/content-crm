import type { NextRequest } from "next/server";
import { DEFAULT_MODEL, getAnthropicClient } from "@/lib/anthropic";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import {
  createContentItem,
  getContentItem,
  listChatMessages,
  setContentItemPlatforms,
  updateContentItemFields,
  updateContentItemStage,
} from "@/lib/actions";
import { PLATFORMS, STAGES } from "@/lib/constants";
import type { Stage } from "@/lib/types";
import { getSession, setSession } from "@/lib/telegram-session";
import {
  answerCallbackQuery,
  editMessageText,
  sendChatAction,
  sendMessage,
  splitMessage,
} from "@/lib/telegram";
import { formatItemCard, renderBoard, renderStageList, renderStagePicker } from "@/lib/telegram-ui";
import { analyzeChannel } from "@/lib/channel-analysis";
import {
  addCompetitorPost,
  createCompetitor,
  deleteCompetitor,
  getDraftPost,
  listCompetitorPosts,
  updateDraftPostStatus,
} from "@/lib/competitor-actions";
import { fetchChannelPosts } from "@/lib/channel-analysis";
import { fetchYoutubeChannelPosts } from "@/lib/youtube";
import { runComparison } from "@/lib/competitor-analysis";
import { COMPETITOR_PLATFORM_LABEL, renderCompetitorsMenu, renderPlatformChoice } from "@/lib/competitor-ui";
import type { CompetitorPlatform } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

function ownChannelHandle(): string {
  const handle = process.env.TELEGRAM_OWN_CHANNEL;
  if (!handle) throw new Error("TELEGRAM_OWN_CHANNEL не задан в .env.local");
  return handle.replace(/^@/, "");
}

interface TelegramUser {
  id: number;
}

interface TelegramChat {
  id: number;
}

interface TelegramMessage {
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: { chat: TelegramChat; message_id: number };
  data?: string;
}

interface TelegramUpdate {
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

function isAllowed(userId: number) {
  const allowed = process.env.TELEGRAM_ALLOWED_USER_ID;
  if (!allowed) return true;
  return allowed
    .split(",")
    .map((s) => s.trim())
    .includes(String(userId));
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-telegram-bot-api-secret-token");
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || secret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response("Forbidden", { status: 401 });
  }

  const update = (await req.json().catch(() => null)) as TelegramUpdate | null;
  if (!update) return new Response("ok");

  try {
    if (update.message) await handleMessage(update.message);
    else if (update.callback_query) await handleCallback(update.callback_query);
  } catch (err) {
    console.error("Ошибка Telegram webhook:", err);
    const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
    if (chatId) {
      await sendMessage(chatId, "⚠️ Что-то пошло не так. Попробуйте /start.").catch(() => {});
    }
  }

  return new Response("ok");
}

async function handleMessage(message: TelegramMessage) {
  const chatId = message.chat.id;
  const userId = message.from?.id;

  if (!userId || !isAllowed(userId)) {
    await sendMessage(chatId, "⛔ Доступ запрещён.");
    return;
  }

  const text = (message.text ?? "").trim();

  if (text === "/start") {
    await setSession(chatId, "idle", null);
    const { text: t, keyboard } = await renderBoard();
    await sendMessage(chatId, `Привет! Это бот Контент-CRM — та же база, что и в веб-версии.\n\n${t}`, keyboard);
    return;
  }
  if (text === "/cancel") {
    await setSession(chatId, "idle", null);
    await sendMessage(chatId, "Отменено.");
    return;
  }
  if (text === "/board") {
    const { text: t, keyboard } = await renderBoard();
    await sendMessage(chatId, t, keyboard);
    return;
  }
  if (text === "/new") {
    await setSession(chatId, "new_title", null);
    await sendMessage(chatId, "Введите название идеи:");
    return;
  }
  if (text.startsWith("/analyze")) {
    const username = text.replace("/analyze", "").trim().replace(/^@/, "");
    if (!username) {
      await sendMessage(chatId, "Использование: /analyze @username_канала");
      return;
    }
    await sendMessage(chatId, `🔍 Разбираю канал @${username}, это может занять минуту...`);
    try {
      const result = await analyzeChannel(username);
      for (const chunk of splitMessage(result)) {
        await sendMessage(chatId, chunk);
      }
    } catch (err) {
      console.error("Ошибка анализа канала:", err);
      await sendMessage(
        chatId,
        "Не удалось разобрать канал. Проверь, что username указан верно и аккаунт для анализа настроен (TELEGRAM_USER_SESSION)."
      );
    }
    return;
  }
  if (text === "/competitors") {
    const { text: t, keyboard } = await renderCompetitorsMenu();
    await sendMessage(chatId, t, keyboard);
    return;
  }
  if (text === "/compare") {
    await runCompareAndNotify(chatId);
    return;
  }

  if (!text) {
    await sendMessage(chatId, "Пришлите текстовое сообщение.");
    return;
  }

  const session = await getSession(chatId);

  if (text === "/done" && session.state === "add_competitor_posts" && session.item_id) {
    await setSession(chatId, "idle", null);
    const posts = await listCompetitorPosts(session.item_id, 1000);
    await sendMessage(chatId, `✅ Готово, сохранено постов: ${posts.length}.`);
    return;
  }

  if (session.state === "new_title") {
    const item = await createContentItem(text);
    await setSession(chatId, "idle", item.id);
    const { text: t, keyboard } = formatItemCard(item);
    await sendMessage(chatId, `✅ Идея создана.\n\n${t}`, keyboard);
    return;
  }

  if (session.state === "edit_notes" && session.item_id) {
    await updateContentItemFields(session.item_id, { idea_notes: text });
    await setSession(chatId, "idle", session.item_id);
    const item = await getContentItem(session.item_id);
    if (item) {
      const { text: t, keyboard } = formatItemCard(item);
      await sendMessage(chatId, `✅ Заметки обновлены.\n\n${t}`, keyboard);
    }
    return;
  }

  if (session.state === "edit_script" && session.item_id) {
    await updateContentItemFields(session.item_id, { script_body: text });
    await setSession(chatId, "idle", session.item_id);
    const item = await getContentItem(session.item_id);
    if (item) {
      const { text: t, keyboard } = formatItemCard(item);
      await sendMessage(chatId, `✅ Контент обновлён.\n\n${t}`, keyboard);
    }
    return;
  }

  if (session.state === "chat" && session.item_id) {
    await handleAiChat(chatId, session.item_id, text);
    return;
  }

  if (session.state === "add_competitor_handle") {
    const platform = session.context.platform as CompetitorPlatform;
    const handle = text.replace(/^@/, "");
    const competitor = await createCompetitor(platform, handle, handle);

    if (platform === "telegram" || platform === "youtube") {
      await sendMessage(chatId, "🔍 Проверяю доступ и подтягиваю посты...");
      try {
        const posts =
          platform === "telegram"
            ? await fetchChannelPosts(handle)
            : (await fetchYoutubeChannelPosts(handle)).map((p) => ({ text: p.text, views: p.views }));
        for (const p of posts.slice(0, 20)) {
          await addCompetitorPost(competitor.id, p.text, "auto", p.views);
        }
        await setSession(chatId, "idle", null);
        await sendMessage(chatId, `✅ Добавлен ${COMPETITOR_PLATFORM_LABEL[platform]} @${handle}, найдено постов: ${posts.length}.`);
      } catch (err) {
        console.error("Ошибка авто-добавления конкурента:", err);
        await setSession(chatId, "idle", null);
        await sendMessage(
          chatId,
          `⚠️ Конкурент добавлен, но не удалось подтянуть посты автоматически (${platform === "youtube" ? "проверь YOUTUBE_API_KEY" : "проверь username"}).`
        );
      }
      return;
    }

    await setSession(chatId, "add_competitor_posts", competitor.id);
    await sendMessage(
      chatId,
      `Добавлен ${COMPETITOR_PLATFORM_LABEL[platform]} @${handle}. Пришли несколько примеров постов текстом, по одному сообщению — когда закончишь, отправь /done.`
    );
    return;
  }

  if (session.state === "add_competitor_posts" && session.item_id) {
    await addCompetitorPost(session.item_id, text, "manual");
    await sendMessage(chatId, "✅ Пост сохранён. Пришли ещё или отправь /done.");
    return;
  }

  const { text: t, keyboard } = await renderBoard();
  await sendMessage(chatId, `Не понял команду. /new — новая идея, /board — доска.\n\n${t}`, keyboard);
}

async function runCompareAndNotify(chatId: number) {
  let ownHandle: string;
  try {
    ownHandle = ownChannelHandle();
  } catch {
    await sendMessage(chatId, "⚠️ Не задан TELEGRAM_OWN_CHANNEL — укажи username своего канала в переменных окружения.");
    return;
  }

  await sendMessage(chatId, "🎯 Сравниваю с конкурентами и готовлю черновики постов, это может занять пару минут...");

  try {
    const { analysis, drafts } = await runComparison(ownHandle);
    for (const chunk of splitMessage(analysis)) {
      await sendMessage(chatId, chunk);
    }

    if (drafts.length === 0) {
      await sendMessage(chatId, "Черновики постов не удалось сформировать — попробуй ещё раз.");
      return;
    }

    for (const [i, draft] of drafts.entries()) {
      await sendMessage(chatId, `📝 <b>Черновик ${i + 1}</b>\n\n${draft.text}`, [
        [
          { text: "✅ Опубликовать в канал", callback_data: `draftpub:${draft.id}` },
          { text: "❌ Отклонить", callback_data: `draftrej:${draft.id}` },
        ],
      ]);
    }
  } catch (err) {
    console.error("Ошибка сравнения с конкурентами:", err);
    await sendMessage(chatId, "Не удалось выполнить сравнение. Проверь настройки (свой канал, MTProto-сессию) и попробуй снова.");
  }
}

async function handleCallback(cbq: TelegramCallbackQuery) {
  const chatId = cbq.message?.chat.id;
  const messageId = cbq.message?.message_id;
  const userId = cbq.from?.id;
  const data = cbq.data ?? "";

  if (!chatId || !messageId) return;
  if (!userId || !isAllowed(userId)) {
    await answerCallbackQuery(cbq.id, "Доступ запрещён");
    return;
  }
  const [action, ...rest] = data.split(":");

  if (action === "v") {
    await answerCallbackQuery(cbq.id, "✅ Все изменения уже сохранены");
    return;
  }
  await answerCallbackQuery(cbq.id);

  switch (action) {
    case "m":
    case "b": {
      await setSession(chatId, "idle", null);
      const { text, keyboard } = await renderBoard();
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "n": {
      await setSession(chatId, "new_title", null);
      await editMessageText(chatId, messageId, "Введите название идеи (ответьте сообщением):");
      return;
    }
    case "bs": {
      const { text, keyboard } = await renderStageList(Number(rest[0]));
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "o": {
      const item = await getContentItem(rest[0]);
      if (!item) {
        await editMessageText(chatId, messageId, "Карточка не найдена.");
        return;
      }
      await setSession(chatId, "idle", item.id);
      const { text, keyboard } = formatItemCard(item);
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "s": {
      const item = await getContentItem(rest[0]);
      if (!item) return;
      const { text, keyboard } = renderStagePicker(item);
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "S": {
      const [id, idxStr] = rest;
      const stage = STAGES[Number(idxStr)]?.id as Stage | undefined;
      if (stage) await updateContentItemStage(id, stage);
      const item = await getContentItem(id);
      if (item) {
        const { text, keyboard } = formatItemCard(item);
        await editMessageText(chatId, messageId, `✅ Стадия обновлена.\n\n${text}`, keyboard);
      }
      return;
    }
    case "P": {
      const [id, idxStr] = rest;
      const platform = PLATFORMS[Number(idxStr)]?.id;
      const item = await getContentItem(id);
      if (item && platform) {
        const next = item.platforms.includes(platform)
          ? item.platforms.filter((p) => p !== platform)
          : [...item.platforms, platform];
        await setContentItemPlatforms(id, next);
      }
      const updated = await getContentItem(id);
      if (updated) {
        const { text, keyboard } = formatItemCard(updated);
        await editMessageText(chatId, messageId, text, keyboard);
      }
      return;
    }
    case "e": {
      const id = rest[0];
      await setSession(chatId, "edit_notes", id);
      await editMessageText(
        chatId,
        messageId,
        "Отправьте новый текст заметок идеи одним сообщением (заменит текущий).\n/cancel — отмена"
      );
      return;
    }
    case "r": {
      const id = rest[0];
      await setSession(chatId, "edit_script", id);
      await editMessageText(
        chatId,
        messageId,
        "Отправьте новый текст контента одним сообщением (заменит текущий).\n/cancel — отмена"
      );
      return;
    }
    case "c": {
      const id = rest[0];
      await setSession(chatId, "chat", id);
      await editMessageText(
        chatId,
        messageId,
        "🤖 Режим AI-чата включён. Пишите сообщения — отвечу как ассистент по сценарию.\n/cancel — выйти",
        [[{ text: "⏹ Завершить чат", callback_data: `o:${id}` }]]
      );
      return;
    }
    case "comp": {
      await setSession(chatId, "idle", null);
      const { text, keyboard } = await renderCompetitorsMenu();
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "compadd": {
      const { text, keyboard } = renderPlatformChoice();
      await editMessageText(chatId, messageId, text, keyboard);
      return;
    }
    case "compplat": {
      const platform = rest[0] as CompetitorPlatform;
      await setSession(chatId, "add_competitor_handle", null, { platform });
      await editMessageText(
        chatId,
        messageId,
        `Пришли username конкурента в ${COMPETITOR_PLATFORM_LABEL[platform]} (ответь сообщением, например @username):`
      );
      return;
    }
    case "compdel": {
      await deleteCompetitor(rest[0]);
      const { text, keyboard } = await renderCompetitorsMenu();
      await editMessageText(chatId, messageId, `✅ Удалено.\n\n${text}`, keyboard);
      return;
    }
    case "compare": {
      await runCompareAndNotify(chatId);
      return;
    }
    case "draftpub": {
      const draft = await getDraftPost(rest[0]);
      let ownHandle: string;
      try {
        ownHandle = ownChannelHandle();
      } catch {
        await editMessageText(chatId, messageId, "⚠️ Не задан TELEGRAM_OWN_CHANNEL, не могу опубликовать.");
        return;
      }
      if (!draft) {
        await editMessageText(chatId, messageId, "Черновик не найден.");
        return;
      }
      const sent = await sendMessage(`@${ownHandle}`, draft.text);
      if (sent) {
        await updateDraftPostStatus(draft.id, "published", sent.message_id);
        await editMessageText(chatId, messageId, `✅ Опубликовано в канал.\n\n${draft.text}`);
      } else {
        await editMessageText(chatId, messageId, "⚠️ Не удалось опубликовать — проверь, что бот админ канала с правом постить.");
      }
      return;
    }
    case "draftrej": {
      const draft = await getDraftPost(rest[0]);
      await updateDraftPostStatus(rest[0], "rejected");
      await editMessageText(chatId, messageId, `❌ Отклонено.\n\n${draft?.text ?? ""}`);
      return;
    }
  }
}

async function handleAiChat(chatId: number, itemId: string, userText: string) {
  const item = await getContentItem(itemId);
  if (!item) {
    await sendMessage(chatId, "Карточка не найдена, выхожу из чата.");
    await setSession(chatId, "idle", null);
    return;
  }

  const supabase = getSupabaseServerClient();
  const history = await listChatMessages(itemId);

  await supabase.from("chat_messages").insert({ content_item_id: itemId, role: "user", content: userText });
  await sendChatAction(chatId, "typing");

  const systemPrompt = `Ты — ассистент по редактированию сценариев для блогера/контент-мейкера. Вот текущие материалы, с которыми работает пользователь:

Название: ${item.title || "(без названия)"}
Заметки идеи: ${item.idea_notes || "(нет)"}

Текущий текст сценария:
"""
${item.script_body || "(сценарий пока пуст)"}
"""

Помогай улучшать структуру, вовлечённость, длину под платформу и т.д. Отвечай на русском, по делу, без лишней воды.`;

  const messages = [
    ...history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    { role: "user" as const, content: userText },
  ];

  const anthropic = getAnthropicClient();
  let assistantText = "";

  try {
    const res = await anthropic.messages.create({
      model: DEFAULT_MODEL,
      max_tokens: 2048,
      system: systemPrompt,
      messages,
    });
    assistantText = res.content
      .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
      .map((block) => block.text)
      .join("\n");
  } catch (err) {
    console.error("Ошибка Anthropic в Telegram-чате:", err);
    assistantText = "Не удалось получить ответ от ИИ. Попробуйте ещё раз.";
  }

  await supabase.from("chat_messages").insert({ content_item_id: itemId, role: "assistant", content: assistantText });

  for (const chunk of splitMessage(assistantText)) {
    await sendMessage(chatId, chunk);
  }
}
