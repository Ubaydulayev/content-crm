import type { PlatformId, Stage } from "./types";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "idea", label: "Идея" },
  { id: "developing", label: "В разработке" },
  { id: "script_ready", label: "Сценарий готов" },
  { id: "recording_editing", label: "Съёмка/Монтаж" },
  { id: "scheduled", label: "Запланировано" },
  { id: "published", label: "Опубликовано" },
];

export const PLATFORMS: { id: PlatformId; label: string; color: string }[] = [
  { id: "instagram", label: "Instagram", color: "#E1306C" },
  { id: "youtube", label: "YouTube", color: "#FF0000" },
  { id: "telegram", label: "Telegram", color: "#26A5E4" },
  { id: "tiktok", label: "TikTok", color: "#000000" },
];

export function platformById(id: PlatformId) {
  return PLATFORMS.find((p) => p.id === id)!;
}

export function stageLabel(id: Stage) {
  return STAGES.find((s) => s.id === id)?.label ?? id;
}
