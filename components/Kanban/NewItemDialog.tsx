"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createContentItem } from "@/lib/actions";

export function NewItemDialog() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  async function handleCreate() {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await createContentItem(title.trim());
      setTitle("");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Не удалось создать идею. Попробуйте ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus size={16} />
        Добавить идею
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Новая идея">
        <Textarea
          autoFocus
          placeholder="О чём контент?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          minRows={2}
        />
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Отмена
          </Button>
          <Button onClick={handleCreate} disabled={saving || !title.trim()}>
            {saving ? "Создаём…" : "Создать"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
