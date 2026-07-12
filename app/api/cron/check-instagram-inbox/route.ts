import type { NextRequest } from "next/server";
import { checkInstagramInbox } from "@/lib/instagram-inbox";

export const runtime = "nodejs";
export const maxDuration = 60;

// Дёргается тем же внешним cron-сервисом, что и publish-scheduled (см. тот
// route для объяснения, почему не встроенный Vercel Cron). Раз в 10-15 минут
// достаточно — Instagram Graph API не отдаёт данные быстрее.
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-cron-secret") ?? new URL(req.url).searchParams.get("secret");
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return new Response("Forbidden", { status: 401 });
  }

  try {
    const result = await checkInstagramInbox();
    return Response.json({ ok: true, ...result });
  } catch (err) {
    console.error("Ошибка проверки инбокса Instagram:", err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
