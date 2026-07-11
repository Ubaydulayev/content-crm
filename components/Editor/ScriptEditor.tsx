"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface ScriptEditorProps {
  value: string;
  onChange: (v: string) => void;
  onOpenAiChat: () => void;
}

export function ScriptEditor({ value, onChange, onOpenAiChat }: ScriptEditorProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="block text-xs font-medium text-muted">Сценарий</label>
        <Button variant="secondary" onClick={onOpenAiChat}>
          <Sparkles size={15} />
          AI-помощник
        </Button>
      </div>
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Начните писать сценарий…"
        minRows={16}
        className="text-sm leading-relaxed"
      />
    </div>
  );
}
