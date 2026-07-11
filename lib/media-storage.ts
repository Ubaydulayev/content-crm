import "server-only";
import { getSupabaseServerClient } from "./supabase-server";

const TELEGRAM_API = "https://api.telegram.org";
const BUCKET = "draft-media";

function botToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN не задан в .env.local");
  return token;
}

// Telegram отдаёт file_id, по нему нужно сначала получить file_path, а потом
// скачать сам файл с отдельного файлового хоста.
export async function downloadTelegramFile(fileId: string): Promise<{ buffer: Buffer; contentType: string }> {
  const infoRes = await fetch(`${TELEGRAM_API}/bot${botToken()}/getFile?file_id=${fileId}`);
  const info = await infoRes.json();
  if (!info.ok) throw new Error(`Telegram getFile error: ${JSON.stringify(info)}`);

  const filePath = info.result.file_path as string;
  const fileRes = await fetch(`${TELEGRAM_API}/file/bot${botToken()}/${filePath}`);
  if (!fileRes.ok) throw new Error(`Не удалось скачать файл из Telegram: ${fileRes.status}`);

  const contentType = fileRes.headers.get("content-type") || guessContentType(filePath);
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  return { buffer, contentType };
}

function guessContentType(filePath: string): string {
  if (filePath.endsWith(".mp4")) return "video/mp4";
  if (filePath.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

// Заливает файл в публичный bucket и возвращает публичную ссылку —
// Instagram Graph API умеет забирать медиа только по публичному URL.
export async function uploadDraftMedia(buffer: Buffer, contentType: string, extension: string): Promise<string> {
  const supabase = getSupabaseServerClient();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType,
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
