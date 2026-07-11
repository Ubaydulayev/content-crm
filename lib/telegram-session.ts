import "server-only";
import { getSupabaseServerClient } from "./supabase-server";

export type TelegramState = "idle" | "new_title" | "edit_notes" | "edit_script" | "chat";

export interface TelegramSession {
  state: TelegramState;
  item_id: string | null;
}

export async function getSession(chatId: number): Promise<TelegramSession> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("telegram_sessions")
    .select("state, item_id")
    .eq("chat_id", chatId)
    .maybeSingle();

  return {
    state: (data?.state as TelegramState) ?? "idle",
    item_id: data?.item_id ?? null,
  };
}

export async function setSession(chatId: number, state: TelegramState, itemId: string | null) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("telegram_sessions")
    .upsert({ chat_id: chatId, state, item_id: itemId, updated_at: new Date().toISOString() });

  if (error) throw error;
}
