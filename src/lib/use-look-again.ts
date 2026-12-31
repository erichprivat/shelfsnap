"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Looks again while books are being looked up, for five minutes at most: the day's budget may have run out. */
export function useLookAgain(waiting: boolean) {
  const router = useRouter();
  const left = useRef(30);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (left.current-- > 0) router.refresh();
      else clearInterval(timer);
    }, 10_000);
    return () => clearInterval(timer);
  }, [waiting, router]);
}
