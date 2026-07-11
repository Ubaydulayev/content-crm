import type { PlatformId } from "@/lib/types";

type IconProps = { size?: number; className?: string };

function InstagramIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" />
    </svg>
  );
}

function YoutubeIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="2" y="5" width="20" height="14" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M10.5 9.5L15 12l-4.5 2.5v-5z" fill="currentColor" />
    </svg>
  );
}

function TelegramIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
      <path
        d="M6.5 12.3l10-4.2c.7-.3 1.4.3 1.1 1l-1.7 8.4a.85.85 0 01-1.3.5l-2.9-2.2-1.5 1.4c-.2.2-.5.2-.6-.1l-.4-2.7-2.5-1.2c-.6-.3-.6-1 .1-1.3z"
        fill="currentColor"
      />
    </svg>
  );
}

function TiktokIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M15 3.5c.5 2 2 3.4 4 3.6v3a7 7 0 01-4-1.3v6.7a5.6 5.6 0 11-5.6-5.6c.3 0 .6 0 .9.1v3.1a2.5 2.5 0 102.7 2.5V3.5H15z"
        fill="currentColor"
      />
    </svg>
  );
}

export const PLATFORM_ICONS: Record<PlatformId, (props: IconProps) => React.ReactElement> = {
  instagram: InstagramIcon,
  youtube: YoutubeIcon,
  telegram: TelegramIcon,
  tiktok: TiktokIcon,
};
