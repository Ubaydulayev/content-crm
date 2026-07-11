"use server";

import { revalidatePath } from "next/cache";
import { getSupabaseServerClient } from "./supabase-server";
import type { ChatMessage, ContentItem, PlatformId, Stage } from "./types";

async function withPlatforms(items: Omit<ContentItem, "platforms">[]) {
  const supabase = getSupabaseServerClient();
  const ids = items.map((i) => i.id);
  if (ids.length === 0) return items.map((i) => ({ ...i, platforms: [] as PlatformId[] }));

  const { data: links, error } = await supabase
    .from("content_item_platforms")
    .select("content_item_id, platform_id")
    .in("content_item_id", ids);

  if (error) throw error;

  const platformsByItem = new Map<string, PlatformId[]>();
  for (const link of links ?? []) {
    const list = platformsByItem.get(link.content_item_id) ?? [];
    list.push(link.platform_id as PlatformId);
    platformsByItem.set(link.content_item_id, list);
  }

  return items.map((i) => ({ ...i, platforms: platformsByItem.get(i.id) ?? [] }));
}

export async function listContentItems(): Promise<ContentItem[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("content_items")
    .select("*")
    .order("position", { ascending: true });

  if (error) throw error;
  return withPlatforms(data ?? []);
}

export async function getContentItem(id: string): Promise<ContentItem | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("content_items")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const [withPlatform] = await withPlatforms([data]);
  return withPlatform;
}

export async function createContentItem(title: string): Promise<ContentItem> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("content_items")
    .insert({ title })
    .select("*")
    .single();

  if (error) throw error;
  revalidatePath("/board");

  const [withPlatform] = await withPlatforms([data]);
  return withPlatform;
}

export async function updateContentItemStage(id: string, stage: Stage) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("content_items").update({ stage }).eq("id", id);
  if (error) throw error;
  revalidatePath("/board");
}

export async function updateContentItemFields(
  id: string,
  fields: Partial<Pick<ContentItem, "title" | "idea_notes" | "script_body" | "stage">>
) {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("content_items").update(fields).eq("id", id);
  if (error) throw error;
  revalidatePath("/board");
  revalidatePath(`/items/${id}`);
}

export async function listChatMessages(contentItemId: string): Promise<ChatMessage[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("content_item_id", contentItemId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function setContentItemPlatforms(id: string, platforms: PlatformId[]) {
  const supabase = getSupabaseServerClient();

  const { error: deleteError } = await supabase
    .from("content_item_platforms")
    .delete()
    .eq("content_item_id", id);
  if (deleteError) throw deleteError;

  if (platforms.length > 0) {
    const { error: insertError } = await supabase
      .from("content_item_platforms")
      .insert(platforms.map((platform_id) => ({ content_item_id: id, platform_id })));
    if (insertError) throw insertError;
  }

  revalidatePath("/board");
  revalidatePath(`/items/${id}`);
}
