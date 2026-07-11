"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { ItemMetaForm } from "./ItemMetaForm";
import { ScriptEditor } from "./ScriptEditor";
import { AiChatPanel } from "./AiChatPanel";
import { Button } from "@/components/ui/button";
import { setContentItemPlatforms, updateContentItemFields } from "@/lib/actions";
import type { ChatMessage, ContentItem, PlatformId, Stage } from "@/lib/types";

export function ItemEditor({
  item,
  initialChatMessages,
}: {
  item: ContentItem;
  initialChatMessages: ChatMessage[];
}) {
  const [title, setTitle] = useState(item.title);
  const [ideaNotes, setIdeaNotes] = useState(item.idea_notes);
  const [scriptBody, setScriptBody] = useState(item.script_body);
  const [stage, setStage] = useState<Stage>(item.stage);
  const [platforms, setPlatforms] = useState<PlatformId[]>(item.platforms);
  const [saving, setSaving] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await Promise.all([
        updateContentItemFields(item.id, {
          title,
          idea_notes: ideaNotes,
          script_body: scriptBody,
          stage,
        }),
        setContentItemPlatforms(item.id, platforms),
      ]);
      toast.success("Сохранено");
    } catch {
      toast.error("Не удалось сохранить. Попробуйте ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 px-8 py-8 max-w-3xl mx-auto w-full">
      <div className="flex items-center justify-between mb-6">
        <Link href="/board" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground transition-colors">
          <ArrowLeft size={15} />
          К доске
        </Link>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Сохраняем…" : "Сохранить"}
        </Button>
      </div>

      <div className="flex flex-col gap-8">
        <ItemMetaForm
          title={title}
          onTitleChange={setTitle}
          ideaNotes={ideaNotes}
          onIdeaNotesChange={setIdeaNotes}
          stage={stage}
          onStageChange={setStage}
          platforms={platforms}
          onPlatformsChange={setPlatforms}
        />
        <ScriptEditor value={scriptBody} onChange={setScriptBody} onOpenAiChat={() => setChatOpen(true)} />
      </div>

      <AiChatPanel
        contentItemId={item.id}
        initialMessages={initialChatMessages}
        open={chatOpen}
        onClose={() => setChatOpen(false)}
      />
    </div>
  );
}
