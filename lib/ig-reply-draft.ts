import "server-only";
import { DEFAULT_MODEL, getAnthropicClient } from "./anthropic";

function brandContext() {
  return (
    process.env.IG_BRAND_CONTEXT ||
    "Ты отвечаешь от имени владельца Instagram-аккаунта. Пиши по-человечески, тепло, по делу."
  );
}

function firstText(content: { type: string; text?: string }[]): string {
  return content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

export async function generateCommentReply(commentText: string, username: string): Promise<string> {
  const prompt = `${brandContext()}

Тебе нужно ответить на комментарий под постом в Instagram. Ответ должен быть коротким (1-2 предложения), тёплым и по существу того, что написал человек — не общая фраза вроде "спасибо!".

Комментарий${username ? ` от ${username}` : ""}:
"${commentText}"

Ответь ТОЛЬКО текстом ответа, без кавычек и пояснений.`;

  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });
  return firstText(res.content as { type: string; text?: string }[]);
}

export async function generateDmReply(messageText: string, username: string): Promise<string> {
  const prompt = `${brandContext()}

Тебе нужно ответить на личное сообщение в Instagram. Ответ должен быть коротким (1-3 предложения), тёплым и полезным, без канцелярита и "мы всегда рады помочь".

Сообщение${username ? ` от ${username}` : " от подписчика"}:
"${messageText}"

Ответь ТОЛЬКО текстом ответа, без кавычек и пояснений.`;

  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 300,
    messages: [{ role: "user", content: prompt }],
  });
  return firstText(res.content as { type: string; text?: string }[]);
}
