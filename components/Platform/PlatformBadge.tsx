import { platformById } from "@/lib/constants";
import type { PlatformId } from "@/lib/types";
import { PLATFORM_ICONS } from "./PlatformIcons";

export function PlatformBadge({ id }: { id: PlatformId }) {
  const platform = platformById(id);
  const Icon = PLATFORM_ICONS[id];

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ backgroundColor: `${platform.color}14`, color: platform.color }}
    >
      <Icon size={12} />
      {platform.label}
    </span>
  );
}
