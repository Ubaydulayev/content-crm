import type { NextRequest } from "next/server";
import { listDuePendingScheduledDrafts, markDraftFailed, markDraftPublished, updateDraftPostStatus } from "@/lib/competitor-actions";
import { ownChannelHandle } from "@/lib/competitor-analysis";
import { sendMessage } from "@/lib/telegram";
import { publishInstagramDraft } from "@/lib/instagram";

export const runtime = "nodejs";
export const maxDuration = 30;

// Дёргается внешним cron-сервисом раз в минуту (Vercel Cron на Hobby-плане
// не даёт точности до минуты — только раз в сутки). Публикует черновики,
// у которых наступило scheduled_at, независимо от того, открыт ли ещё /smm.
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-cron-secret") ?? new URL(req.url).searchParams.get("secret");
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return new Response("Forbidden", { status: 401 });
  }

  let handle: string;
  try {
    handle = ownChannelHandle();
  } catch {
    return Response.json({ ok: false, error: "TELEGRAM_OWN_CHANNEL не задан" }, { status: 500 });
  }

  const due = await listDuePendingScheduledDrafts();
  let published = 0;
  const ownerId = process.env.TELEGRAM_ALLOWED_USER_ID?.split(",")[0]?.trim();

  for (const draft of due) {
    try {
      if (draft.platform === "instagram") {
        if (!draft.media_url || !draft.media_type) {
          console.error(`У запланированного Instagram-черновика ${draft.id} нет медиа`);
          continue;
        }
        const mediaId = await publishInstagramDraft(draft.media_type, draft.media_url, draft.text);
        await markDraftPublished(draft.id, mediaId);
        published++;
        if (ownerId) {
          await sendMessage(Number(ownerId), `✅ Запланированный пост опубликован в Instagram.`);
        }
        continue;
      }

      const sent = await sendMessage(`@${handle}`, draft.text);
      if (!sent) {
        console.error(`Не удалось опубликовать запланированный черновик ${draft.id}`);
        continue;
      }
      await updateDraftPostStatus(draft.id, "published", sent.message_id);
      published++;

      if (ownerId) {
        await sendMessage(Number(ownerId), `✅ Запланированный пост опубликован:\n\n${draft.text}`);
      }
    } catch (err) {
      console.error(`Ошибка публикации запланированного черновика ${draft.id}:`, err);
      if (draft.platform === "instagram") {
        await markDraftFailed(draft.id, err instanceof Error ? err.message : String(err));
      }
    }
  }

  return Response.json({ ok: true, checked: due.length, published });
}
