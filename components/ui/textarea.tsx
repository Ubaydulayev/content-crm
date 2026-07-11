import { cn } from "@/lib/utils";
import TextareaAutosize, { type TextareaAutosizeProps } from "react-textarea-autosize";

export function Textarea({ className, ...props }: TextareaAutosizeProps) {
  return (
    <TextareaAutosize
      className={cn(
        "w-full resize-none rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-colors",
        className
      )}
      {...props}
    />
  );
}
