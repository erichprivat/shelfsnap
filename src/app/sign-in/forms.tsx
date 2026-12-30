"use client";

import { useActionState, useState } from "react";
import { rememberInviteAction, sendMagicLinkAction } from "@/app/actions/account";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { HOME, signInPath } from "@/lib/next-path";

export function MagicLinkForm({ next = HOME, email = "" }: { next?: string; email?: string }) {
  const [state, action, pending] = useActionState(sendMagicLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state?.email ?? email} placeholder="you@example.com" autoFocus />
      </Field>
      <ErrorText>{state?.error}</ErrorText>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Email me a link"}
      </Button>
    </form>
  );
}

/** On the "check your email" page: the same link again, to the same address. */
export function ResendForm({ next, email }: { next: string; email: string }) {
  const [state, action, pending] = useActionState(sendMagicLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="again" value="1" />
      <Button type="submit" variant="line" disabled={pending}>
        {pending ? "Sending…" : "Send it again"}
      </Button>
      <ErrorText>{state?.error}</ErrorText>
    </form>
  );
}

const LABELS = { google: "Continue with Google", apple: "Continue with Apple" } as const;

export function SocialButtons({ providers, next = HOME }: { providers: ("google" | "apple")[]; next?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {providers.map((p) => (
        <Button
          key={p}
          variant="line"
          size="lg"
          disabled={busy !== null}
          onClick={async () => {
            setBusy(p);
            setError(null);
            if (next.startsWith("/join/") || next.startsWith("/i/")) await rememberInviteAction(next);
            const res = await authClient.signIn.social({ provider: p, callbackURL: next, newUserCallbackURL: next, errorCallbackURL: signInPath(next) });
            if (res.error) {
              setError("That didn't work. Try again, or use your email instead.");
              setBusy(null);
            }
          }}
        >
          {busy === p ? "Opening…" : LABELS[p]}
        </Button>
      ))}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
