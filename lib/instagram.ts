import "server-only";

// Публикация через официальный Instagram Graph API ("API setup with
// Instagram login" — Business Login, без привязки к Facebook-странице).
// Тот же поток, что используется в проекте xauusdbola_bot: двухшаговая
// публикация (создать контейнер по публичной ссылке -> дождаться обработки
// -> опубликовать), хост graph.instagram.com.
//
// Ограничение API: медиа публикуется по публичной ссылке, не файлом —
// Instagram сам скачивает файл по media_url, поэтому он должен быть
// доступен извне (см. lib/media-storage.ts, Supabase Storage bucket).

export class InstagramAPIError extends Error {}

function accountId() {
  const id = process.env.IG_BUSINESS_ACCOUNT_ID;
  if (!id) throw new InstagramAPIError("IG_BUSINESS_ACCOUNT_ID не задан в .env.local");
  return id;
}

function accessToken() {
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) throw new InstagramAPIError("IG_ACCESS_TOKEN не задан в .env.local");
  return token;
}

function baseUrl() {
  const version = process.env.IG_GRAPH_API_VERSION || "v25.0";
  return `https://graph.instagram.com/${version}`;
}

async function handle(res: Response): Promise<Record<string, unknown>> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    throw new InstagramAPIError(`Graph API error ${res.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function post(path: string, data: Record<string, string>): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({ ...data, access_token: accessToken() });
  const res = await fetch(`${baseUrl()}/${path}`, { method: "POST", body: params });
  return handle(res);
}

async function get(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ ...params, access_token: accessToken() });
  const res = await fetch(`${baseUrl()}/${path}?${query}`);
  return handle(res);
}

// Messaging endpoint (DM) хочет JSON-тело, а не form-data, в отличие от остальных.
async function postJson(path: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({ access_token: accessToken() });
  const res = await fetch(`${baseUrl()}/${path}?${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handle(res);
}

async function createContainer(mediaUrlField: "image_url" | "video_url", mediaUrl: string, caption: string, isReel: boolean) {
  const data: Record<string, string> = { [mediaUrlField]: mediaUrl, caption };
  if (isReel) data.media_type = "REELS";
  const resp = await post(`${accountId()}/media`, data);
  return resp.id as string;
}

async function waitUntilReady(containerId: string, timeoutMs: number) {
  const pollMs = 5000;
  let elapsed = 0;
  while (elapsed < timeoutMs) {
    const resp = await get(containerId, { fields: "status_code,status" });
    const code = resp.status_code as string | undefined;
    if (code === "FINISHED") return;
    if (code === "ERROR") {
      throw new InstagramAPIError(
        `Контейнер ${containerId} не обработан: ${resp.status ?? "нет деталей"}. ` +
          `Частая причина: Instagram не смог скачать файл по ссылке, либо формат/размер не подходит.`
      );
    }
    await new Promise((r) => setTimeout(r, pollMs));
    elapsed += pollMs;
  }
  throw new InstagramAPIError(`Не дождались обработки контейнера ${containerId}`);
}

async function publishContainer(containerId: string) {
  const resp = await post(`${accountId()}/media_publish`, { creation_id: containerId });
  return resp.id as string;
}

export async function publishInstagramImage(imageUrl: string, caption: string): Promise<string> {
  const containerId = await createContainer("image_url", imageUrl, caption, false);
  await waitUntilReady(containerId, 180_000);
  return publishContainer(containerId);
}

export async function publishInstagramVideo(videoUrl: string, caption: string): Promise<string> {
  const containerId = await createContainer("video_url", videoUrl, caption, true);
  await waitUntilReady(containerId, 300_000);
  return publishContainer(containerId);
}

export async function publishInstagramDraft(mediaType: "photo" | "video", mediaUrl: string, caption: string): Promise<string> {
  return mediaType === "video" ? publishInstagramVideo(mediaUrl, caption) : publishInstagramImage(mediaUrl, caption);
}

// -- комментарии ---------------------------------------------------------

export interface IgMediaSummary {
  id: string;
  caption?: string;
  timestamp?: string;
  permalink?: string;
}

export interface IgComment {
  id: string;
  text: string;
  username?: string;
  timestamp?: string;
}

export async function getRecentMedia(limit = 10): Promise<IgMediaSummary[]> {
  const resp = await get(`${accountId()}/media`, { fields: "id,caption,timestamp,permalink", limit: String(limit) });
  return (resp.data as IgMediaSummary[]) ?? [];
}

export async function getComments(mediaId: string): Promise<IgComment[]> {
  const resp = await get(`${mediaId}/comments`, { fields: "id,text,username,timestamp" });
  return (resp.data as IgComment[]) ?? [];
}

export async function replyToComment(commentId: string, message: string): Promise<string> {
  const resp = await post(`${commentId}/replies`, { message });
  return resp.id as string;
}

// -- личные сообщения (Conversations + Messaging API) --------------------

export interface IgConversationMessageStub {
  id: string;
}

export interface IgMessage {
  id: string;
  created_time?: string;
  from?: { id: string; username?: string };
  to?: { data: { id: string; username?: string }[] };
  message?: string;
}

export async function getConversations(limit = 20): Promise<{ id: string }[]> {
  const resp = await get("me/conversations", { platform: "instagram", limit: String(limit) });
  return (resp.data as { id: string }[]) ?? [];
}

export async function getConversationMessageIds(conversationId: string): Promise<IgConversationMessageStub[]> {
  const resp = await get(conversationId, { fields: "messages" });
  const messages = resp.messages as { data?: IgConversationMessageStub[] } | undefined;
  return messages?.data ?? [];
}

export async function getMessage(messageId: string): Promise<IgMessage> {
  return (await get(messageId, { fields: "id,created_time,from,to,message" })) as unknown as IgMessage;
}

export async function sendDirectMessage(recipientIgsid: string, text: string): Promise<string | undefined> {
  const resp = await postJson(`${accountId()}/messages`, { recipient: { id: recipientIgsid }, message: { text } });
  return resp.message_id as string | undefined;
}
