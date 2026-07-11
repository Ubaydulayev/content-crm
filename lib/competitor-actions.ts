"use server";

import { getSupabaseServerClient } from "./supabase-server";
import type { Competitor, CompetitorPlatform, CompetitorPost, DraftPost } from "./types";

export async function listCompetitors(): Promise<Competitor[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("competitors").select("*").order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function getCompetitor(id: string): Promise<Competitor | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("competitors").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createCompetitor(platform: CompetitorPlatform, handle: string, label = ""): Promise<Competitor> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("competitors")
    .insert({ platform, handle, label })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCompetitor(id: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("competitors").delete().eq("id", id);
  if (error) throw error;
}

export async function addCompetitorPost(
  competitorId: string,
  text: string,
  source: "manual" | "auto" = "manual",
  views: number | null = null,
  postedAt: Date | null = null
): Promise<CompetitorPost> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("competitor_posts")
    .insert({
      competitor_id: competitorId,
      text,
      source,
      views,
      posted_at: postedAt?.toISOString() ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function listCompetitorPosts(competitorId: string, limit = 50): Promise<CompetitorPost[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("competitor_posts")
    .select("*")
    .eq("competitor_id", competitorId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function replaceAutoCompetitorPosts(
  competitorId: string,
  posts: { text: string; views: number | null; postedAt: Date | null }[]
) {
  const supabase = getSupabaseServerClient();
  const { error: deleteError } = await supabase
    .from("competitor_posts")
    .delete()
    .eq("competitor_id", competitorId)
    .eq("source", "auto");
  if (deleteError) throw deleteError;

  if (posts.length === 0) return;

  const { error: insertError } = await supabase.from("competitor_posts").insert(
    posts.map((p) => ({
      competitor_id: competitorId,
      text: p.text,
      source: "auto" as const,
      views: p.views,
      posted_at: p.postedAt?.toISOString() ?? null,
    }))
  );
  if (insertError) throw insertError;
}

export async function createDraftPost(text: string): Promise<DraftPost> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("draft_posts").insert({ text }).select("*").single();
  if (error) throw error;
  return data;
}

export async function createInstagramDraftPost(
  mediaUrl: string,
  mediaType: "photo" | "video",
  caption: string
): Promise<DraftPost> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("draft_posts")
    .insert({ text: caption, platform: "instagram", media_url: mediaUrl, media_type: mediaType })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateDraftPostText(id: string, text: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("draft_posts").update({ text }).eq("id", id);
  if (error) throw error;
}

export async function markDraftPublished(id: string, igMediaId: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("draft_posts")
    .update({ status: "published", ig_media_id: igMediaId, error: null })
    .eq("id", id);
  if (error) throw error;
}

export async function markDraftFailed(id: string, errorMessage: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("draft_posts").update({ status: "failed", error: errorMessage }).eq("id", id);
  if (error) throw error;
}

export async function getDraftPost(id: string): Promise<DraftPost | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.from("draft_posts").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateDraftPostStatus(
  id: string,
  status: DraftPost["status"],
  telegramMessageId?: number
) {
  const supabase = getSupabaseServerClient();
  const fields: Record<string, unknown> = { status };
  if (telegramMessageId !== undefined) fields.telegram_message_id = telegramMessageId;
  const { error } = await supabase.from("draft_posts").update(fields).eq("id", id);
  if (error) throw error;
}

export async function listPendingDrafts(limit = 20): Promise<DraftPost[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("draft_posts")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export async function scheduleDraftPost(id: string, scheduledAt: Date) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("draft_posts")
    .update({ scheduled_at: scheduledAt.toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function cancelScheduledDraft(id: string) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("draft_posts").update({ scheduled_at: null }).eq("id", id);
  if (error) throw error;
}

export async function listDuePendingScheduledDrafts(): Promise<DraftPost[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("draft_posts")
    .select("*")
    .eq("status", "pending")
    .not("scheduled_at", "is", null)
    .lte("scheduled_at", new Date().toISOString());
  if (error) throw error;
  return data ?? [];
}
