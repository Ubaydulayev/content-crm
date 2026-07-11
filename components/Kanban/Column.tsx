"use client";

import { useDroppable } from "@dnd-kit/core";
import type { ContentItem, Stage } from "@/lib/types";
import { Card } from "./Card";

interface ColumnProps {
  stage: Stage;
  label: string;
  items: ContentItem[];
}

export function Column({ stage, label, items }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });

  return (
    <div className="flex w-75 shrink-0 flex-col">
      <div className="flex items-center justify-between px-1 mb-3">
        <h2 className="text-sm font-semibold text-foreground">{label}</h2>
        <span className="text-xs text-muted-foreground">{items.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={`flex flex-col gap-3 min-h-30 rounded-xl p-1 transition-colors ${
          isOver ? "bg-accent/5" : ""
        }`}
      >
        {items.map((item) => (
          <Card key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
