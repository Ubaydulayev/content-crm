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
