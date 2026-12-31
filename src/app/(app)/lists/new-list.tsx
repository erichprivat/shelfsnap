"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createListAction } from "@/app/actions/lists";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";

export function NewList() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const { pending, error, go } = useAction();
  if (!open) return <Button onClick={() => setOpen(true)}>New list</Button>;
  return (
    <form
      className="flex w-full flex-col gap-2 sm:w-96"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const res = await createListAction(name);
          // Straight to picking books; with an empty library that page passes on to the list itself.
          if (res.ok) router.push(`/lists/${res.data}/add`);
          return res;
        });
      }}
    >
      <label htmlFor="list-name" className="label">
        Name of the list
      </label>
      <div className="flex">
        <Input id="list-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} className="min-w-0 border-r-0" />
        <Button disabled={pending || !name.trim()} className="shrink-0">
          Create
        </Button>
      </div>
      <Button type="button" variant="quiet" className="self-start" onClick={() => (setOpen(false), setName(""))}>
        Cancel
      </Button>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
