"use client";

import { useState } from "react";
import { savePasswordAction } from "@/app/actions/account";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password";
import { useAction } from "@/lib/use-action";

/** Set a password, or change the one there is. */
export function PasswordForm({ email, has, askCurrent }: { email: string; has: boolean; askCurrent: boolean }) {
  const { pending, error, go, setError } = useAction();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!open)
    return (
      <div className="flex flex-col items-start gap-2">
        <Button
          variant="line"
          onClick={() => {
            setSaved(false);
            setError(null);
            setOpen(true);
          }}
        >
          {has ? "Change password" : "Set a password"}
        </Button>
        {saved && <p role="status">Password saved.</p>}
      </div>
    );
  return (
    <form
      className="flex max-w-sm flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        go(() => savePasswordAction(undefined, form), () => {
          setSaved(true);
          setOpen(false);
        });
      }}
    >
      {/* Tells password managers which account this is for. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      {askCurrent && (
        <Field label="Current password" hint="Forgot it? Sign out, sign in with an email link, then come back here.">
          <Input name="current" type="password" autoComplete="current-password" required maxLength={MAX_PASSWORD} autoFocus />
        </Field>
      )}
      <Field label="New password" hint={`At least ${MIN_PASSWORD} characters.${has ? " Your other devices will be signed out." : ""}`}>
        <Input name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={MAX_PASSWORD} autoFocus={!askCurrent} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending}>{pending ? "Saving…" : "Save password"}</Button>
        <Button type="button" variant="quiet" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
