import { notFound } from "next/navigation";
import { ItemEditor } from "@/components/Editor/ItemEditor";
import { getContentItem, listChatMessages } from "@/lib/actions";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getContentItem(id);
  if (!item) notFound();

  const chatMessages = await listChatMessages(id);

  return <ItemEditor item={item} initialChatMessages={chatMessages} />;
}
