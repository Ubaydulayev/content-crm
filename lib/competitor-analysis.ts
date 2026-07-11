import "server-only";
import { fetchChannelPosts } from "./channel-analysis";
import { fetchYoutubeChannelPosts } from "./youtube";
import { listCompetitors, listCompetitorPosts, replaceAutoCompetitorPosts, createDraftPost } from "./competitor-actions";
import { DEFAULT_MODEL, getAnthropicClient } from "./anthropic";
import { sendMessage, splitMessage } from "./telegram";
import type { Competitor, DraftPost } from "./types";

export interface CompareResult {
  analysis: string;
  drafts: DraftPost[];
}

export function ownChannelHandle(): string {
  const handle = process.env.TELEGRAM_OWN_CHANNEL;
  if (!handle) throw new Error("TELEGRAM_OWN_CHANNEL не задан в .env.local");
  return handle.replace(/^@/, "");
}

async function refreshAutoPosts(competitor: Competitor) {
  if (competitor.platform === "telegram") {
    const posts = await fetchChannelPosts(competitor.handle.replace(/^@/, ""));
    await replaceAutoCompetitorPosts(
      competitor.id,
      posts.slice(0, 30).map((p) => ({ text: p.text, views: p.views, postedAt: p.date }))
    );
  } else if (competitor.platform === "youtube") {
    const posts = await fetchYoutubeChannelPosts(competitor.handle, 20);
    await replaceAutoCompetitorPosts(
      competitor.id,
      posts.map((p) => ({ text: p.text, views: p.views, postedAt: p.postedAt }))
    );
  }
}

export async function runComparison(ownHandle: string): Promise<CompareResult> {
  const ownPosts = await fetchChannelPosts(ownHandle.replace(/^@/, ""));
  const competitors = await listCompetitors();

  const competitorSections: string[] = [];
  for (const competitor of competitors) {
    if (competitor.platform === "telegram" || competitor.platform === "youtube") {
      try {
        await refreshAutoPosts(competitor);
      } catch (err) {
        console.error(`Не удалось обновить посты конкурента ${competitor.handle}:`, err);
      }
    }
    const posts = await listCompetitorPosts(competitor.id, 30);
    if (posts.length === 0) continue;
    const label = competitor.label || competitor.handle;
    const lines = posts
      .slice(0, 20)
      .map((p) => `- (👁 ${p.views ?? "—"}) ${p.text.slice(0, 200)}`)
      .join("\n");
    competitorSections.push(`### ${competitor.platform.toUpperCase()} — ${label}\n${lines}`);
  }

  const ownLines = ownPosts
    .slice(0, 30)
    .map((p) => `- (👁 ${p.views ?? "—"}) ${p.text.slice(0, 200)}`)
    .join("\n");

  const prompt = `Мой Telegram-канал, последние посты:
${ownLines || "(постов пока нет)"}

Посты конкурентов по платформам:
${competitorSections.join("\n\n") || "(конкуренты ещё не добавлены)"}

Сравни мой контент с конкурентами и ответь СТРОГО в этом формате (заголовки ровно такие же, с "### "):

### АНАЛИЗ
Что из контента конкурентов заходит лучше, чем у меня, что можно позаимствовать (форматы, темы, подача), в чём мои сильные стороны на их фоне. Структурированно, по делу, на русском.

### ЧЕРНОВИК 1
Готовый текст поста для моего Telegram-канала на основе анализа — с учётом моего стиля и ниши.

### ЧЕРНОВИК 2
Второй вариант поста, другая тема или подача.

### ЧЕРНОВИК 3
Третий вариант поста.`;

  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 3000,
    messages: [{ role: "user", content: prompt }],
  });

  const fullText = res.content
    .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  const sections = fullText.split(/###\s+/).slice(1);
  let analysis = "";
  const draftTexts: string[] = [];
  for (const section of sections) {
    const [headerLine, ...rest] = section.split("\n");
    const body = rest.join("\n").trim();
    if (/^АНАЛИЗ/i.test(headerLine)) analysis = body;
    else if (/^ЧЕРНОВИК/i.test(headerLine)) draftTexts.push(body);
  }

  if (!analysis && draftTexts.length === 0) {
    analysis = fullText;
  }

  const drafts: DraftPost[] = [];
  for (const text of draftTexts) {
    drafts.push(await createDraftPost(text));
  }

  return { analysis: analysis || fullText, drafts };
}

export async function runComparisonAndNotify(chatId: number) {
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
