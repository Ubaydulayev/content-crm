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
import { formatItemCard, renderBoard, renderInstagramDraftCard, renderInteractionCard, renderStageList, renderStagePicker } from "@/lib/telegram-ui";
import { analyzeChannel } from "@/lib/channel-analysis";
import {
  addCompetitorPost,
  cancelScheduledDraft,
  createCompetitor,
  createInstagramDraftPost,
  deleteCompetitor,
  getDraftPost,
  listCompetitorPosts,
  markDraftFailed,
  markDraftPublished,
  updateDraftPostStatus,
  updateDraftPostText,
} from "@/lib/competitor-actions";
import { fetchChannelPosts } from "@/lib/channel-analysis";
import { fetchYoutubeChannelPosts } from "@/lib/youtube";
import { ownChannelHandle, runComparisonAndNotify } from "@/lib/competitor-analysis";
import { COMPETITOR_PLATFORM_LABEL, renderCompetitorsMenu, renderPlatformChoice } from "@/lib/competitor-ui";
import type { CompetitorPlatform } from "@/lib/types";
import { handleSmmTurn } from "@/lib/smm";
import { downloadTelegramFile, uploadDraftMedia } from "@/lib/media-storage";
import { publishInstagramDraft, replyToComment, sendDirectMessage } from "@/lib/instagram";
import { checkInstagramInbox } from "@/lib/instagram-inbox";
import { getInteraction, markInteractionFailed, markInteractionRejected, markInteractionReplied, updateInteractionReplyText } from "@/lib/ig-interactions";

export const runtime = "nodejs";
export const maxDuration = 60;

interface TelegramUser {
  id: number;
}

interface TelegramChat {
  id: number;
}

interface TelegramPhotoSize {
  file_id: string;
}

interface TelegramVideo {
  file_id: string;
  mime_type?: string;
}

interface TelegramMessage {
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  caption?: string;
  photo?: TelegramPhotoSize[];
  video?: TelegramVideo;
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

  if (message.photo || message.video) {
    await handleInstagramMedia(chatId, message);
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
    await runComparisonAndNotify(chatId);
    return;
  }
  if (text === "/smm") {
    await setSession(chatId, "smm_chat", null);
    await sendMessage(
      chatId,
      "🤝 Режим SMM-специалиста включён. Пиши, что нужно — могу проанализировать конкурентов, придумать пост на тему, опубликовать текст или черновик в канал. Команда /thanks — закончить."
    );
    return;
  }
  if (text === "/thanks") {
    await setSession(chatId, "idle", null);
    await sendMessage(chatId, "Договорились! Обращайся, когда понадоблюсь снова. 👋");
    return;
  }
  if (text === "/inbox") {
    await sendMessage(chatId, "🔍 Проверяю новые комментарии и личные сообщения в Instagram...");
    try {
      const { comments, dms } = await checkInstagramInbox();
      if (comments + dms === 0) {
        await sendMessage(chatId, "Новых комментариев и сообщений нет.");
      } else {
        await sendMessage(chatId, `Готово. Новых комментариев: ${comments}, сообщений: ${dms} — карточки выше.`);
      }
    } catch (err) {
      console.error("Ошибка проверки инбокса Instagram:", err);
      await sendMessage(chatId, "⚠️ Не удалось проверить Instagram. Проверь IG_ACCESS_TOKEN/IG_BUSINESS_ACCOUNT_ID.");
    }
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

  if (session.state === "edit_ig_caption" && session.item_id) {
    await updateDraftPostText(session.item_id, text);
    await setSession(chatId, "idle", null);
    const draft = await getDraftPost(session.item_id);
    if (draft) {
      const { text: t, keyboard } = renderInstagramDraftCard(draft);
      await sendMessage(chatId, `✅ Подпись обновлена.\n\n${t}`, keyboard);
    }
    return;
  }

  if (session.state === "edit_ig_int_reply" && session.item_id) {
    await updateInteractionReplyText(session.item_id, text);
    await setSession(chatId, "idle", null);
    const interaction = await getInteraction(session.item_id);
    if (interaction) {
      const { text: t, keyboard } = renderInteractionCard(interaction);
      await sendMessage(chatId, `✅ Ответ обновлён.\n\n${t}`, keyboard);
    }
    return;
  }

  if (session.state === "chat" && session.item_id) {
    await handleAiChat(chatId, session.item_id, text);
    return;
  }

  if (session.state === "smm_chat") {
    await handleSmmTurn(chatId, text);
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

// Фото/видео, присланное боту напрямую, становится черновиком поста для
// Instagram: скачиваем файл из Telegram, заливаем в публичный Storage
// (Instagram Graph API публикует медиа только по публичной ссылке),
// заводим pending-черновик и показываем карточку одобрения — тот же
// алгоритм, что в instagram-ai-agent (очередь -> одобрение -> публикация).
async function handleInstagramMedia(chatId: number, message: TelegramMessage) {
  const isVideo = Boolean(message.video);
  const fileId = isVideo ? message.video!.file_id : message.photo![message.photo!.length - 1].file_id;
  const caption = (message.caption ?? "").trim();

  await sendChatAction(chatId, "typing");

  try {
    const { buffer, contentType } = await downloadTelegramFile(fileId);
    const extension = isVideo ? "mp4" : "jpg";
    const mediaUrl = await uploadDraftMedia(buffer, contentType, extension);

    const draft = await createInstagramDraftPost(mediaUrl, isVideo ? "video" : "photo", caption);
    const { text, keyboard } = renderInstagramDraftCard(draft);
    await sendMessage(chatId, text, keyboard);
  } catch (err) {
    console.error("Ошибка загрузки медиа для Instagram:", err);
    await sendMessage(chatId, "⚠️ Не удалось загрузить файл. Попробуй ещё раз.");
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
      await runComparisonAndNotify(chatId);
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
    case "schedcancel": {
      const draft = await getDraftPost(rest[0]);
      await cancelScheduledDraft(rest[0]);
      await editMessageText(chatId, messageId, `❌ Плановая публикация отменена (черновик остался в ожидании).\n\n${draft?.text ?? ""}`);
      return;
    }
    case "igpub": {
      const draft = await getDraftPost(rest[0]);
      if (!draft || !draft.media_url || !draft.media_type) {
        await editMessageText(chatId, messageId, "Черновик не найден.");
        return;
      }
      await editMessageText(chatId, messageId, "⏳ Публикую в Instagram, это может занять минуту...");
      try {
        const mediaId = await publishInstagramDraft(draft.media_type, draft.media_url, draft.text);
        await markDraftPublished(draft.id, mediaId);
        const updated = await getDraftPost(draft.id);
        if (updated) {
          const { text, keyboard } = renderInstagramDraftCard(updated);
          await editMessageText(chatId, messageId, text, keyboard);
        }
      } catch (err) {
        console.error("Ошибка публикации в Instagram:", err);
        const message = err instanceof Error ? err.message : String(err);
        await markDraftFailed(draft.id, message);
        const updated = await getDraftPost(draft.id);
        if (updated) {
          const { text, keyboard } = renderInstagramDraftCard(updated);
          await editMessageText(chatId, messageId, text, keyboard);
        }
      }
      return;
    }
    case "igcap": {
      const id = rest[0];
      await setSession(chatId, "edit_ig_caption", id);
      await editMessageText(
        chatId,
        messageId,
        "Пришли новый текст подписи одним сообщением.\n/cancel — отмена"
      );
      return;
    }
    case "igrej": {
      const draft = await getDraftPost(rest[0]);
      await updateDraftPostStatus(rest[0], "rejected");
      await editMessageText(chatId, messageId, `❌ Отклонено.\n\n${draft?.text ?? "(без подписи)"}`);
      return;
    }
    case "igintsend": {
      const interaction = await getInteraction(rest[0]);
      if (!interaction) {
        await editMessageText(chatId, messageId, "Не найдено.");
        return;
      }
      await editMessageText(chatId, messageId, "⏳ Отправляю ответ...");
      try {
        if (interaction.kind === "comment") {
          await replyToComment(interaction.external_id, interaction.suggested_reply);
        } else {
          if (!interaction.sender_id) throw new Error("Нет получателя для личного сообщения");
          await sendDirectMessage(interaction.sender_id, interaction.suggested_reply);
        }
        await markInteractionReplied(interaction.id);
      } catch (err) {
        console.error("Ошибка отправки ответа в Instagram:", err);
        await markInteractionFailed(interaction.id, err instanceof Error ? err.message : String(err));
      }
      const updated = await getInteraction(interaction.id);
      if (updated) {
        const { text, keyboard } = renderInteractionCard(updated);
        await editMessageText(chatId, messageId, text, keyboard);
      }
      return;
    }
    case "igintedit": {
      const id = rest[0];
      await setSession(chatId, "edit_ig_int_reply", id);
      await editMessageText(chatId, messageId, "Пришли новый текст ответа одним сообщением.\n/cancel — отмена");
      return;
    }
    case "igintskip": {
      const interaction = await getInteraction(rest[0]);
      await markInteractionRejected(rest[0]);
      await editMessageText(chatId, messageId, `❌ Пропущено.\n\n${interaction?.original_text ?? ""}`);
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
