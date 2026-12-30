"use client";

import { useEffect } from "react";
import { Broken } from "@/components/notice";
import { LinkButton } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Broken
      retry={retry}
      home={
        <LinkButton href="/home" variant="line">
          Home
        </LinkButton>
      }
    />
  );
}
