import "server-only";
import { DEFAULT_MODEL, getAnthropicClient } from "./anthropic";

// Если вместе с фото/видео прислали не готовую подпись, а просьбу/вопрос
// ("напиши текст про...", "о чём написать?") — генерируем подпись по этой
// просьбе вместо того, чтобы публиковать её как есть.
export async function resolveCaption(rawText: string): Promise<string> {
  if (!rawText.trim()) return rawText;

  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 600,
    messages: [
      {
        role: "user",
        content: `Мне прислали текст вместе с фото/видео для поста в Instagram:\n\n"""\n${rawText}\n"""\n\nЕсли это уже готовая подпись — верни её без изменений. Если это инструкция или просьба помочь написать подпись (например "напиши текст про...", "помоги с подписью", "о чём написать?", любой вопрос) — напиши на основе этой инструкции готовую вовлекающую подпись для поста. Ответь ТОЛЬКО финальным текстом подписи, без пояснений и без кавычек вокруг всего текста.`,
      },
    ],
  });

  return res.content
    .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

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
