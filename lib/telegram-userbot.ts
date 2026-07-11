import "server-only";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";

let clientPromise: Promise<TelegramClient> | null = null;

// Клиент уровня обычного аккаунта (MTProto), не бота — нужен, чтобы читать
// полную историю каналов. Сессия создаётся один раз локально через
// `npm run telegram:login` и хранится в TELEGRAM_USER_SESSION.
export async function getUserbotClient(): Promise<TelegramClient> {
  if (clientPromise) return clientPromise;

  const apiId = Number(process.env.TELEGRAM_API_ID);
  const apiHash = process.env.TELEGRAM_API_HASH;
  const session = process.env.TELEGRAM_USER_SESSION;

  if (!apiId || !apiHash || !session) {
    throw new Error(
      "TELEGRAM_API_ID / TELEGRAM_API_HASH / TELEGRAM_USER_SESSION не заданы — выполните npm run telegram:login"
    );
  }

  clientPromise = (async () => {
    const client = new TelegramClient(new StringSession(session), apiId, apiHash, {
      connectionRetries: 3,
    });
    await client.connect();
    return client;
  })();

  return clientPromise;
}
