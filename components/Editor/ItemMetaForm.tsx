"use client";

import { PlatformPicker } from "@/components/Platform/PlatformPicker";
import { Textarea } from "@/components/ui/textarea";
import { STAGES } from "@/lib/constants";
import type { PlatformId, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ItemMetaFormProps {
  title: string;
  onTitleChange: (v: string) => void;
  ideaNotes: string;
  onIdeaNotesChange: (v: string) => void;
  stage: Stage;
  onStageChange: (v: Stage) => void;
  platforms: PlatformId[];
  onPlatformsChange: (v: PlatformId[]) => void;
}

export function ItemMetaForm({
  title,
  onTitleChange,
  ideaNotes,
  onIdeaNotesChange,
  stage,
  onStageChange,
  platforms,
  onPlatformsChange,
}: ItemMetaFormProps) {
  return (
    <div className="flex flex-col gap-5">
      <input
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder="Название"
        className="text-xl font-semibold text-foreground placeholder:text-muted-foreground outline-none bg-transparent"
      />

      <div>
        <label className="block text-xs font-medium text-muted mb-2">Заметки идеи</label>
        <Textarea
          value={ideaNotes}
          onChange={(e) => onIdeaNotesChange(e.target.value)}
          placeholder="О чём материал, ключевая мысль, зацепка…"
          minRows={2}
        />
      </div>

      <div className="flex flex-wrap gap-6">
        <div>
          <label className="block text-xs font-medium text-muted mb-2">Стадия</label>
          <select
            value={stage}
            onChange={(e) => onStageChange(e.target.value as Stage)}
            className={cn(
              "rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
            )}
          >
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-muted mb-2">Платформы</label>
          <PlatformPicker value={platforms} onChange={onPlatformsChange} />
        </div>
      </div>
    </div>
  );
}
