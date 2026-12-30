"use client";

import { useEffect } from "react";
import { Broken } from "@/components/notice";
import "./globals.css";

/** The last resort, when even the page around the page fails. A plain link, since the router may be what broke. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center p-4">
        <title>This page didn&apos;t load</title>
        <Broken
          retry={retry}
          home={
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/" className="link">
              Go to Readmoth
            </a>
          }
        />
      </body>
    </html>
  );
}
