"use client";

import { useActionState, useState, type ReactNode } from "react";
import { passwordSignInAction, rememberInviteAction, sendMagicLinkAction } from "@/app/actions/account";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { HOME, signInPath } from "@/lib/next-path";
import { MAX_PASSWORD } from "@/lib/password";

/** Sign in with an email link, or with a password for readers who set one. */
export function EmailForm({ next = HOME, email: known = "" }: { next?: string; email?: string }) {
  const [withPassword, setWithPassword] = useState(false);
  const [email, setEmail] = useState(known);
  const swap = (
    <Button type="button" variant="quiet" size="sm" className="self-start" onClick={() => setWithPassword(!withPassword)}>
      {withPassword ? "Email me a link instead" : "Use a password instead"}
    </Button>
  );
  return withPassword ? <PasswordForm next={next} email={email} onEmail={setEmail} swap={swap} /> : <MagicLinkForm next={next} email={email} onEmail={setEmail} swap={swap} />;
}

type FormProps = { next: string; email: string; onEmail: (email: string) => void; swap: ReactNode };

function PasswordForm({ next, email, onEmail, swap }: FormProps) {
  const [state, action, pending] = useActionState(passwordSignInAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => onEmail(e.target.value)} autoFocus={!email} />
      </Field>
      <Field label="Password" hint="No password yet, or forgot it? Sign in with an email link, then set one under You.">
        <Input name="password" type="password" autoComplete="current-password" required maxLength={MAX_PASSWORD} autoFocus={Boolean(email)} />
      </Field>
      <ErrorText>{state?.error}</ErrorText>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      {swap}
    </form>
  );
}

function MagicLinkForm({ next, email, onEmail, swap }: FormProps) {
  const [state, action, pending] = useActionState(sendMagicLinkAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => onEmail(e.target.value)} placeholder="you@example.com" autoFocus />
      </Field>
      <ErrorText>{state?.error}</ErrorText>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : "Email me a link"}
      </Button>
      {swap}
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
