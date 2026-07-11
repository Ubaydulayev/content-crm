import "server-only";

export interface YoutubePost {
  text: string;
  views: number | null;
  postedAt: Date;
}

const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";

// Принимает @handle, произвольный username или ID канала.
export async function fetchYoutubeChannelPosts(handle: string, limit = 20): Promise<YoutubePost[]> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error("YOUTUBE_API_KEY не задан в .env.local");

  const cleanHandle = handle.replace(/^@/, "");

  const channelRes = await fetch(
    `${YOUTUBE_API}/channels?part=contentDetails&forHandle=${encodeURIComponent(cleanHandle)}&key=${apiKey}`
  );
  const channelData = await channelRes.json();
  const uploadsPlaylistId = channelData?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error(`Канал YouTube не найден: ${handle}`);
  }

  const itemsRes = await fetch(
    `${YOUTUBE_API}/playlistItems?part=snippet&playlistId=${uploadsPlaylistId}&maxResults=${limit}&key=${apiKey}`
  );
  const itemsData = await itemsRes.json();
  const items = (itemsData?.items ?? []) as Array<{
    snippet: { title: string; description: string; publishedAt: string; resourceId: { videoId: string } };
  }>;

  const videoIds = items.map((i) => i.snippet.resourceId.videoId).join(",");
  if (!videoIds) return [];

  const statsRes = await fetch(`${YOUTUBE_API}/videos?part=statistics&id=${videoIds}&key=${apiKey}`);
  const statsData = await statsRes.json();
  const viewsByVideoId = new Map<string, number>();
  for (const v of statsData?.items ?? []) {
    viewsByVideoId.set(v.id, Number(v.statistics?.viewCount ?? 0));
  }

  return items.map((i) => ({
    text: `${i.snippet.title}\n${i.snippet.description.slice(0, 200)}`,
    views: viewsByVideoId.get(i.snippet.resourceId.videoId) ?? null,
    postedAt: new Date(i.snippet.publishedAt),
  }));
}
