import "server-only";
import { Api } from "telegram";
import { getUserbotClient } from "./telegram-userbot";
import { DEFAULT_MODEL, getAnthropicClient } from "./anthropic";

export interface ChannelPost {
  id: number;
  date: Date;
  text: string;
  views: number | null;
  forwards: number | null;
}

const MAX_POSTS = 200;

export async function fetchChannelPosts(channelUsername: string): Promise<ChannelPost[]> {
  const client = await getUserbotClient();
  const entity = await client.getEntity(channelUsername);

  const messages = await client.getMessages(entity, { limit: MAX_POSTS });

  return messages
    .filter((m): m is Api.Message => Boolean(m.message))
    .map((m) => ({
      id: m.id,
      date: new Date(m.date * 1000),
      text: m.message,
      views: m.views ?? null,
      forwards: m.forwards ?? null,
    }));
}

export async function analyzeChannel(channelUsername: string): Promise<string> {
  const posts = await fetchChannelPosts(channelUsername);
  if (posts.length === 0) {
    return "Не нашёл текстовых постов в этом канале — либо он пуст, либо аккаунт для анализа не имеет к нему доступа (проверь username и что канал публичный).";
  }

  const byViews = [...posts].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  const top = byViews.slice(0, 5);
  const bottom = byViews.slice(-5).reverse();

  const transcript = posts
    .map((p) => `[${p.date.toISOString().slice(0, 10)}] (👁 ${p.views ?? "—"}) ${p.text.slice(0, 300)}`)
    .join("\n---\n");

  const prompt = `Вот последние ${posts.length} постов Telegram-канала «${channelUsername}» (от новых к старым), с датой и числом просмотров:

${transcript}

Топ-5 постов по просмотрам:
${top.map((p) => `- (👁 ${p.views}) ${p.text.slice(0, 150)}`).join("\n")}

Худшие 5 постов по просмотрам:
${bottom.map((p) => `- (👁 ${p.views}) ${p.text.slice(0, 150)}`).join("\n")}

Проанализируй канал как эксперт по контент-стратегии. Ответь на русском структурированно:
1. Какой контент продвигает автор — темы, формат, стиль, ниша.
2. Сильные стороны — что работает лучше всего, судя по вовлечённости.
3. Слабые стороны — что проседает, что стоит изменить.
4. 3-5 конкретных рекомендаций, что делать дальше.

Без воды, по делу.`;

  const anthropic = getAnthropicClient();
  const res = await anthropic.messages.create({
    model: DEFAULT_MODEL,
    max_tokens: 2048,
    messages: [{ role: "user", content: prompt }],
  });

  return res.content
    .filter((block): block is Extract<typeof block, { type: "text" }> => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}
