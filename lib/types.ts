export type Stage =
  | "idea"
  | "developing"
  | "script_ready"
  | "recording_editing"
  | "scheduled"
  | "published";

export type PlatformId = "instagram" | "youtube" | "telegram" | "tiktok";

export type ChatRole = "user" | "assistant";

export interface ContentItem {
  id: string;
  title: string;
  idea_notes: string;
  script_body: string;
  stage: Stage;
  position: number;
  created_at: string;
  updated_at: string;
  platforms: PlatformId[];
}

export interface ChatMessage {
  id: string;
  content_item_id: string;
  role: ChatRole;
  content: string;
  created_at: string;
}

export type CompetitorPlatform = "telegram" | "youtube" | "instagram" | "tiktok";

export interface Competitor {
  id: string;
  platform: CompetitorPlatform;
  handle: string;
  label: string;
  created_at: string;
}

export interface CompetitorPost {
  id: string;
  competitor_id: string;
  text: string;
  views: number | null;
  posted_at: string | null;
  source: "manual" | "auto";
  created_at: string;
}

export interface DraftPost {
  id: string;
  text: string;
  status: "pending" | "approved" | "rejected" | "published" | "failed";
  telegram_message_id: number | null;
  scheduled_at: string | null;
  created_at: string;
  platform: "telegram" | "instagram";
  media_url: string | null;
  media_type: "photo" | "video" | null;
  ig_media_id: string | null;
  error: string | null;
}

export interface IgInteraction {
  id: string;
  kind: "comment" | "dm";
  external_id: string;
  media_id: string | null;
  conversation_id: string | null;
  sender_id: string | null;
  sender_username: string | null;
  original_text: string;
  suggested_reply: string;
  status: "pending" | "approved" | "rejected" | "replied" | "failed";
  error: string | null;
  telegram_message_id: number | null;
  created_at: string;
  replied_at: string | null;
}
