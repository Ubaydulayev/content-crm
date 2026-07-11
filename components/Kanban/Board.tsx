"use client";

import { useState } from "react";
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import { STAGES } from "@/lib/constants";
import { updateContentItemStage } from "@/lib/actions";
import type { ContentItem, Stage } from "@/lib/types";
import { Column } from "./Column";

export function Board({ initialItems }: { initialItems: ContentItem[] }) {
  const [items, setItems] = useState(initialItems);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const itemId = active.id as string;
    const newStage = over.id as Stage;
    const current = items.find((i) => i.id === itemId);
    if (!current || current.stage === newStage) return;

    const previousStage = current.stage;
    setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, stage: newStage } : i)));

    try {
      await updateContentItemStage(itemId, newStage);
    } catch {
      setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, stage: previousStage } : i)));
      toast.error("Не удалось переместить карточку. Попробуйте ещё раз.");
    }
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {STAGES.map((stage) => (
          <Column
            key={stage.id}
            stage={stage.id}
            label={stage.label}
            items={items.filter((i) => i.stage === stage.id)}
          />
        ))}
      </div>
    </DndContext>
  );
}
