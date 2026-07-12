import "server-only";
import { getSupabaseServerClient } from "./supabase-server";

export type TelegramState =
  | "idle"
  | "new_title"
  | "edit_notes"
  | "edit_script"
  | "chat"
  | "add_competitor_handle"
  | "add_competitor_posts"
  | "smm_chat"
  | "edit_ig_caption";

export interface TelegramSession {
  state: TelegramState;
  item_id: string | null;
  context: Record<string, unknown>;
}

export async function getSession(chatId: number): Promise<TelegramSession> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("telegram_sessions")
    .select("state, item_id, context")
    .eq("chat_id", chatId)
    .maybeSingle();

  return {
    state: (data?.state as TelegramState) ?? "idle",
    item_id: data?.item_id ?? null,
    context: (data?.context as Record<string, unknown>) ?? {},
  };
}

export async function setSession(
  chatId: number,
  state: TelegramState,
  itemId: string | null,
  context: Record<string, unknown> = {}
) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("telegram_sessions")
    .upsert({ chat_id: chatId, state, item_id: itemId, context, updated_at: new Date().toISOString() });

  if (error) throw error;
}

// Возвращает true, если этот update ещё не обрабатывался. Telegram повторно
// шлёт update, если не получил "ok" вовремя — без этой проверки одна и та же
// команда могла выполниться несколько раз подряд.
export async function markUpdateProcessed(updateId: number): Promise<boolean> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("telegram_processed_updates").insert({ update_id: updateId });
  if (error) {
    if (error.code === "23505") return false;
    throw error;
  }
  return true;
}
