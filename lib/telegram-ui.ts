import "server-only";
import { listContentItems } from "./actions";
import { PLATFORMS, STAGES, platformById, stageLabel } from "./constants";
import type { ContentItem } from "./types";
import { escapeHtml, truncate, type InlineKeyboard } from "./telegram";

export function appUrl() {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

export function formatItemCard(item: ContentItem) {
  const platforms = item.platforms.length ? item.platforms.map((p) => platformById(p).label).join(", ") : "—";
  const notesPreview = truncate(item.idea_notes, 500) || "—";
  const scriptPreview = truncate(item.script_body, 500) || "—";

  const text =
    `<b>${escapeHtml(item.title || "(без названия)")}</b>\n` +
    `Стадия: ${escapeHtml(stageLabel(item.stage))}\n` +
    `Платформы: ${escapeHtml(platforms)}\n\n` +
    `<b>Заметки идеи:</b>\n${escapeHtml(notesPreview)}\n\n` +
    `<b>Сценарий:</b>\n${escapeHtml(scriptPreview)}`;

  const keyboard: InlineKeyboard = [
    [
      { text: "✏️ Заметки", callback_data: `e:${item.id}` },
      { text: "📝 Сценарий", callback_data: `r:${item.id}` },
    ],
    [
      { text: "🔀 Стадия", callback_data: `s:${item.id}` },
      { text: "📱 Платформы", callback_data: `p:${item.id}` },
    ],
    [{ text: "🤖 AI-чат", callback_data: `c:${item.id}` }],
    [{ text: "🌐 Открыть в CRM", url: `${appUrl()}/items/${item.id}` }],
    [{ text: "◀️ Доска", callback_data: "b" }],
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

export function renderStagePicker(item: ContentItem) {
  const keyboard: InlineKeyboard = STAGES.map((s, idx) => [
    { text: `${item.stage === s.id ? "• " : ""}${s.label}`, callback_data: `S:${item.id}:${idx}` },
  ]);
  keyboard.push([{ text: "◀️ Отмена", callback_data: `o:${item.id}` }]);

  return { text: `Стадия для «${escapeHtml(item.title || "(без названия)")}»:`, keyboard };
}

export function renderPlatformPicker(item: ContentItem) {
  const keyboard: InlineKeyboard = PLATFORMS.map((p, idx) => [
    { text: `${item.platforms.includes(p.id) ? "✅ " : "⬜️ "}${p.label}`, callback_data: `P:${item.id}:${idx}` },
  ]);
  keyboard.push([{ text: "✅ Готово", callback_data: `o:${item.id}` }]);

  return { text: `Платформы для «${escapeHtml(item.title || "(без названия)")}»:`, keyboard };
}
