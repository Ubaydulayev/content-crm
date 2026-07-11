import "server-only";
import { listCompetitors } from "./competitor-actions";
import { escapeHtml, type InlineKeyboard } from "./telegram";
import type { CompetitorPlatform } from "./types";

export const COMPETITOR_PLATFORM_LABEL: Record<CompetitorPlatform, string> = {
  telegram: "Telegram",
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
};

export async function renderCompetitorsMenu() {
  const competitors = await listCompetitors();
  const lines = competitors.length
    ? competitors
        .map((c) => `• ${COMPETITOR_PLATFORM_LABEL[c.platform]} — ${escapeHtml(c.label || c.handle)}`)
        .join("\n")
    : "Конкуренты ещё не добавлены.";

  const keyboard: InlineKeyboard = competitors.map((c) => [
    {
      text: `🗑 ${COMPETITOR_PLATFORM_LABEL[c.platform]}: ${c.label || c.handle}`,
      callback_data: `compdel:${c.id}`,
    },
  ]);
  keyboard.push([{ text: "➕ Добавить конкурента", callback_data: "compadd" }]);
  keyboard.push([{ text: "🎯 Сравнить и сгенерировать посты", callback_data: "compare" }]);

  return { text: `<b>Конкуренты</b>\n\n${lines}`, keyboard };
}

export function renderPlatformChoice() {
  const keyboard: InlineKeyboard = [
    [{ text: "Telegram", callback_data: "compplat:telegram" }],
    [{ text: "YouTube", callback_data: "compplat:youtube" }],
    [{ text: "Instagram (вручную)", callback_data: "compplat:instagram" }],
    [{ text: "TikTok (вручную)", callback_data: "compplat:tiktok" }],
    [{ text: "◀️ Отмена", callback_data: "comp" }],
  ];
  return { text: "Выбери платформу конкурента:", keyboard };
}
