// Разовый скрипт для получения MTProto-сессии (доступ уровня обычного
// аккаунта, не бота). Запускать локально: `node scripts/telegram-login.mjs`
// Введи API_ID/API_HASH с my.telegram.org, затем номер телефона и код,
// который придёт в Telegram. В конце скрипт выведет session-строку —
// её нужно сохранить как TELEGRAM_USER_SESSION и никому не показывать,
// это эквивалент полного логина в аккаунт.

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = (question) => rl.question(question).then((a) => a.trim());

async function main() {
  const apiId = Number(await ask("API_ID (с my.telegram.org): "));
  const apiHash = await ask("API_HASH (с my.telegram.org): ");

  const client = new TelegramClient(new StringSession(""), apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.start({
    phoneNumber: () => ask("Номер телефона (в формате +998...): "),
    password: () => ask("Пароль двухфакторной аутентификации (Enter, если не включена): "),
    phoneCode: () => ask("Код, который пришёл в Telegram: "),
    onError: (err) => console.error("Ошибка входа:", err),
  });

  console.log("\n✅ Готово! Сохрани строку ниже как TELEGRAM_USER_SESSION — это как пароль, никому не показывай:\n");
  console.log(client.session.save());
  console.log();

  await client.disconnect();
  rl.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
