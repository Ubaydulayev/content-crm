"use server";

import { getSupabaseServerClient } from "./supabase-server";
import type { IgInteraction } from "./types";

export async function interactionExists(externalId: string): Promise<boolean> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("ig_interactions")
    .select("id")
    .eq("external_id", externalId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function createInteraction(input: {
  kind: "comment" | "dm";
  externalId: string;
  mediaId?: string | null;
  conversationId?: string | null;
  senderId?: string | null;
  senderUsername?: string | null;
  originalText: string;
  suggestedReply: string;
}): Promise<IgInteraction> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("ig_interactions")
    .insert({
      kind: input.kind,
      external_id: input.externalId,
      media_id: input.mediaId ?? null,
      conversation_id: input.conversationId ?? null,
      sender_id: input.senderId ?? null,
      sender_username: input.senderUsername ?? null,
      original_text: input.originalText,
      suggested_reply: input.suggestedReply,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function getInteraction(id: string): Promise<IgInteraction | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("ig_interactions").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateInteractionReplyText(id: string, text: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("ig_interactions").update({ suggested_reply: text }).eq("id", id);
  if (error) throw error;
}

export async function markInteractionReplied(id: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("ig_interactions")
    .update({ status: "replied", replied_at: new Date().toISOString(), error: null })
    .eq("id", id);
  if (error) throw error;
}

export async function markInteractionRejected(id: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("ig_interactions").update({ status: "rejected" }).eq("id", id);
  if (error) throw error;
}

export async function markInteractionFailed(id: string, errorMessage: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("ig_interactions").update({ status: "failed", error: errorMessage }).eq("id", id);
  if (error) throw error;
}
