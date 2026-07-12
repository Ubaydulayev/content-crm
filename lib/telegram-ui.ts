import "server-only";
import { listContentItems } from "./actions";
import { PLATFORMS, STAGES, stageLabel } from "./constants";
import type { ContentItem, DraftPost, IgInteraction, PlatformId } from "./types";
import { escapeHtml, truncate, type InlineKeyboard } from "./telegram";

export function appUrl() {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

const PLATFORM_ICON: Record<PlatformId, string> = {
  instagram: "📸",
  tiktok: "🎵",
  youtube: "▶️",
  telegram: "✈️",
};

export function formatItemCard(item: ContentItem) {
  const notesPreview = truncate(item.idea_notes, 500) || "—";
  const contentPreview = truncate(item.script_body, 500) || "—";

  const text =
    `<b>${escapeHtml(item.title || "(без названия)")}</b>\n\n` +
    `📝 <b>Заметки:</b>\n${escapeHtml(notesPreview)}\n\n` +
    `Стадия: <b>${escapeHtml(stageLabel(item.stage))}</b>\n\n` +
    `🎬 <b>Контент:</b>\n${escapeHtml(contentPreview)}`;

  const keyboard: InlineKeyboard = [
    [{ text: "✏️ Изменить заметки", callback_data: `e:${item.id}` }],
    [{ text: `🔀 Стадия: ${stageLabel(item.stage)}`, callback_data: `s:${item.id}` }],
    PLATFORMS.map((p, idx) => ({
      text: `${item.platforms.includes(p.id) ? "✅" : ""}${PLATFORM_ICON[p.id]}`,
      callback_data: `P:${item.id}:${idx}`,
    })),
    [
      { text: "🎬 Контент", callback_data: `r:${item.id}` },
      { text: "🤖 AI-помощник", callback_data: `c:${item.id}` },
    ],
    [{ text: "🌐 Открыть в CRM", url: `${appUrl()}/items/${item.id}` }],
    [
      { text: "◀️ Назад", callback_data: "b" },
      { text: "💾 Сохранить", callback_data: `v:${item.id}` },
    ],
  ];

  return { text, keyboard };
}

export async function renderBoard() {
  const items = await listContentItems();
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.stage, (counts.get(item.stage) ?? 0) + 1);

  const keyboard: InlineKeyboard = STAGES.map((s, idx) => [
    { text: `${s.label} (${counts.get(s.id) ?? 0})`, callback_data: `bs:${idx}` },
  ]);
  keyboard.push([{ text: "➕ Новая идея", callback_data: "n" }]);

  return { text: "📋 <b>Доска</b> — выберите стадию:", keyboard };
}

export async function renderStageList(stageIdx: number) {
  const stage = STAGES[stageIdx];
  if (!stage) return renderBoard();

  const items = (await listContentItems()).filter((i) => i.stage === stage.id);
  const keyboard: InlineKeyboard = items
    .slice(0, 30)
    .map((i) => [{ text: truncate(i.title || "(без названия)", 60), callback_data: `o:${i.id}` }]);
  keyboard.push([{ text: "◀️ Назад", callback_data: "b" }]);

  const text = items.length
    ? `<b>${escapeHtml(stage.label)}</b> — ${items.length} карт.`
    : `<b>${escapeHtml(stage.label)}</b> — пусто.`;

  return { text, keyboard };
}

const IG_STATUS_LABEL: Record<DraftPost["status"], string> = {
  pending: "⏳ Ждёт одобрения",
  approved: "⏳ Одобрен",
  published: "✅ Опубликован",
  rejected: "❌ Отклонён",
  failed: "⚠️ Ошибка публикации",
};

export function renderInstagramDraftCard(draft: DraftPost) {
  const mediaLabel = draft.media_type === "video" ? "🎬 Видео" : "🖼 Фото";
  const captionPreview = truncate(draft.text, 800) || "(без подписи)";

  let text =
    `📸 <b>Пост для Instagram</b> (${mediaLabel})\n\n` +
    `${escapeHtml(captionPreview)}\n\n` +
    `Статус: <b>${IG_STATUS_LABEL[draft.status]}</b>`;

  if (draft.status === "failed" && draft.error) {
    text += `\n\n⚠️ ${escapeHtml(truncate(draft.error, 300))}`;
  }

  const keyboard: InlineKeyboard = [];
  if (draft.status === "pending" || draft.status === "failed") {
    keyboard.push([{ text: "✅ Опубликовать в Instagram", callback_data: `igpub:${draft.id}` }]);
    keyboard.push([{ text: "✏️ Изменить подпись", callback_data: `igcap:${draft.id}` }]);
    keyboard.push([{ text: "❌ Отклонить", callback_data: `igrej:${draft.id}` }]);
  }

  return { text, keyboard };
}

const IG_INTERACTION_STATUS_LABEL: Record<IgInteraction["status"], string> = {
  pending: "⏳ Ждёт ответа",
  approved: "⏳ Одобрено",
  replied: "✅ Отправлено",
  rejected: "❌ Пропущено",
  failed: "⚠️ Ошибка отправки",
};

export function renderInteractionCard(interaction: IgInteraction) {
  const kindLabel = interaction.kind === "dm" ? "✉️ Личное сообщение" : "💬 Комментарий";
  const from = interaction.sender_username ? `@${interaction.sender_username}` : "аноним";

  let text =
    `${kindLabel} от ${escapeHtml(from)}\n\n` +
    `<b>Написали:</b>\n${escapeHtml(truncate(interaction.original_text, 500))}\n\n` +
    `<b>Черновик ответа:</b>\n${escapeHtml(truncate(interaction.suggested_reply, 500))}\n\n` +
    `Статус: <b>${IG_INTERACTION_STATUS_LABEL[interaction.status]}</b>`;

  if (interaction.status === "failed" && interaction.error) {
    text += `\n\n⚠️ ${escapeHtml(truncate(interaction.error, 300))}`;
  }

  const keyboard: InlineKeyboard = [];
  if (interaction.status === "pending" || interaction.status === "failed") {
    keyboard.push([{ text: "✅ Отправить ответ", callback_data: `igintsend:${interaction.id}` }]);
    keyboard.push([{ text: "✏️ Изменить ответ", callback_data: `igintedit:${interaction.id}` }]);
    keyboard.push([{ text: "❌ Пропустить", callback_data: `igintskip:${interaction.id}` }]);
  }

  return { text, keyboard };
}

export function renderStagePicker(item: ContentItem) {
  const keyboard: InlineKeyboard = STAGES.map((s, idx) => [
    { text: `${item.stage === s.id ? "• " : ""}${s.label}`, callback_data: `S:${item.id}:${idx}` },
  ]);
  keyboard.push([{ text: "◀️ Отмена", callback_data: `o:${item.id}` }]);

  return { text: `Стадия для «${escapeHtml(item.title || "(без названия)")}»:`, keyboard };
}
