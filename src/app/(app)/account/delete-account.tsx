"use client";

import { useActionState, useState } from "react";
import { deleteAccountAction } from "@/app/actions/account";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { plural } from "@/lib/labels";

export function DeleteAccount({ books }: { books: number }) {
  const [state, action, pending] = useActionState(deleteAccountAction, undefined);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  return (
    <section className="drawer grid gap-3 p-5 sm:grid-cols-[13rem_1fr_auto] sm:items-start sm:gap-8">
      <h2 className="display text-xl">Delete account</h2>
      <div className="flex max-w-xl flex-col gap-4">
        <p>
          Removes {books ? plural(books, "book") : "your library"}, your shelves, lists, notes, reading history, profile and sign-in details straight away. Challenges you started with others carry on without you. It can&apos;t be undone, so download a backup first if you might want it back.
        </p>
        {open && (
          <form action={action} className="flex flex-col gap-4">
            <Field label="Type delete to confirm">
              <Input name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" autoFocus className="max-w-60" />
            </Field>
            <ErrorText>{state && !state.ok ? state.error : null}</ErrorText>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Button disabled={pending || typed.trim().toLowerCase() !== "delete"}>{pending ? "Deleting…" : "Delete everything"}</Button>
              <Button type="button" variant="quiet" onClick={() => (setOpen(false), setTyped(""))} disabled={pending}>
                Keep my account
              </Button>
            </div>
          </form>
        )}
      </div>
      {!open && (
        <div className="flex shrink-0 sm:justify-end">
          <Button variant="line" onClick={() => setOpen(true)}>
            Delete account…
          </Button>
        </div>
      )}
    </section>
  );
}
