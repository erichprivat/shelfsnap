import type { Metadata } from "next";
import { Notice } from "@/components/notice";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <Notice
      title="There's nothing here"
      actions={
        <>
          <LinkButton href="/library">Go to your library</LinkButton>
          <LinkButton href="/home" variant="line">
            Home
          </LinkButton>
        </>
      }
    >
      <p>It may have been deleted, or it belongs to another reader and isn&apos;t shared with you.</p>
    </Notice>
  );
}
