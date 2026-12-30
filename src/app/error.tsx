"use client";

import { useEffect } from "react";
import { Broken } from "@/components/notice";
import { PlateLayout } from "@/components/plate-layout";
import { LinkButton } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <PlateLayout>
      <Broken
        retry={retry}
        home={
          <LinkButton href="/" variant="line">
            Go to Readmoth
          </LinkButton>
        }
      />
    </PlateLayout>
  );
}
