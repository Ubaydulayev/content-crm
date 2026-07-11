"use client";

import { PLATFORMS } from "@/lib/constants";
import type { PlatformId } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PLATFORM_ICONS } from "./PlatformIcons";

interface PlatformPickerProps {
  value: PlatformId[];
  onChange: (next: PlatformId[]) => void;
}

export function PlatformPicker({ value, onChange }: PlatformPickerProps) {
  function toggle(id: PlatformId) {
    if (value.includes(id)) {
      onChange(value.filter((p) => p !== id));
    } else {
      onChange([...value, id]);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {PLATFORMS.map((platform) => {
        const Icon = PLATFORM_ICONS[platform.id];
        const active = value.includes(platform.id);
        return (
          <button
            key={platform.id}
            type="button"
            onClick={() => toggle(platform.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "border-transparent text-white"
                : "border-border text-muted hover:text-foreground hover:bg-stone-50"
            )}
            style={active ? { backgroundColor: platform.color } : undefined}
          >
            <Icon size={13} />
            {platform.label}
          </button>
        );
      })}
    </div>
  );
}
