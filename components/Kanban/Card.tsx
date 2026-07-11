"use client";

import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";
import Link from "next/link";
import { PlatformBadge } from "@/components/Platform/PlatformBadge";
import type { ContentItem } from "@/lib/types";

export function Card({ item }: { item: ContentItem }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.id,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="group rounded-xl border border-border bg-surface p-4 shadow-subtle hover:shadow-hover transition-shadow cursor-grab active:cursor-grabbing touch-none"
    >
      <Link href={`/items/${item.id}`} className="block">
        <h3 className="text-sm font-medium text-foreground mb-1 line-clamp-2">
          {item.title || "Без названия"}
        </h3>
        {item.idea_notes && (
          <p className="text-xs text-muted line-clamp-2 mb-2">{item.idea_notes}</p>
        )}
        {item.platforms.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {item.platforms.map((p) => (
              <PlatformBadge key={p} id={p} />
            ))}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">
          {formatDistanceToNow(new Date(item.updated_at), { addSuffix: true, locale: ru })}
        </p>
      </Link>
    </div>
  );
}
