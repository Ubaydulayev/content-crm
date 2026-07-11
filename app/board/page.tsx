import { Board } from "@/components/Kanban/Board";
import { NewItemDialog } from "@/components/Kanban/NewItemDialog";
import { listContentItems } from "@/lib/actions";

export default async function BoardPage() {
  const items = await listContentItems();

  return (
    <div className="flex flex-col flex-1 px-8 py-8">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-xl font-semibold text-foreground">Контент</h1>
        <NewItemDialog />
      </div>
      <Board initialItems={items} />
    </div>
  );
}
