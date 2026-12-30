"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/server/action";

/** Next signals redirects and not-found pages by throwing; those have to reach the router. */
const isRouterSignal = (e: unknown) => typeof e === "object" && e !== null && "digest" in e && String(e.digest).startsWith("NEXT_");

/** Runs a server action in a transition and keeps its error message for display. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => Promise<ActionResult<unknown>>, onSuccess?: () => void) =>
    start(async () => {
      setError(null);
      try {
        const res = await fn();
        if (!res.ok) setError(res.error);
        else onSuccess?.();
      } catch (e) {
        if (isRouterSignal(e)) throw e;
        setError("That didn't go through. Check your connection and try again.");
      }
    });
  return { pending, error, go, setError };
}
