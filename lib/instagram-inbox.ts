import "server-only";
import { getComments, getConversationMessageIds, getConversations, getMessage, getRecentMedia } from "./instagram";
import { createInteraction, interactionExists } from "./ig-interactions";
import { generateCommentReply, generateDmReply } from "./ig-reply-draft";
import { sendMessage } from "./telegram";
import { renderInteractionCard } from "./telegram-ui";

function ownerChatId(): number | null {
  const raw = process.env.TELEGRAM_ALLOWED_USER_ID?.split(",")[0]?.trim();
  return raw ? Number(raw) : null;
}

// Один цикл проверки: новые комментарии под последними постами + новые
// входящие личные сообщения. Для каждого нового — черновик ответа от Claude,
// запись в ig_interactions и карточка одобрения в Telegram. Ничего не
// отправляется в Instagram само — только после нажатия кнопки в боте.
export async function checkInstagramInbox(maxItems = 10): Promise<{ comments: number; dms: number }> {
  const chatId = ownerChatId();
  let comments = 0;
  let dms = 0;

  const media = await getRecentMedia(10);
  for (const item of media) {
    if (comments + dms >= maxItems) break;
    let list;
    try {
      list = await getComments(item.id);
    } catch {
      continue;
    }
    for (const comment of list) {
      if (comments + dms >= maxItems) break;
      const text = (comment.text ?? "").trim();
      if (!text) continue;
      if (await interactionExists(comment.id)) continue;

      const reply = await generateCommentReply(text, comment.username ?? "");
      const interaction = await createInteraction({
        kind: "comment",
        externalId: comment.id,
        mediaId: item.id,
        senderUsername: comment.username ?? null,
        originalText: text,
        suggestedReply: reply,
      });
      comments++;

      if (chatId) {
        const { text: cardText, keyboard } = renderInteractionCard(interaction);
        await sendMessage(chatId, cardText, keyboard);
      }
    }
  }

  const conversations = await getConversations(20);
  for (const conv of conversations) {
    if (comments + dms >= maxItems) break;
    let stubs;
    try {
      stubs = await getConversationMessageIds(conv.id);
    } catch {
      continue;
    }
    if (stubs.length === 0) continue;

    const latest = stubs[0];
    if (await interactionExists(latest.id)) continue;

    let full;
    try {
      full = await getMessage(latest.id);
    } catch {
      continue;
    }

    const senderId = full.from?.id;
    if (!senderId || senderId === process.env.IG_BUSINESS_ACCOUNT_ID) continue; // последнее сообщение уже от нас

    const text = (full.message ?? "").trim();
    if (!text) continue;

    const reply = await generateDmReply(text, full.from?.username ?? "");
    const interaction = await createInteraction({
      kind: "dm",
      externalId: latest.id,
      conversationId: conv.id,
      senderId,
      senderUsername: full.from?.username ?? null,
      originalText: text,
      suggestedReply: reply,
    });
    dms++;

    if (chatId) {
      const { text: cardText, keyboard } = renderInteractionCard(interaction);
      await sendMessage(chatId, cardText, keyboard);
    }
  }

  return { comments, dms };
}
