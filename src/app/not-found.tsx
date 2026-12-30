import type { Metadata } from "next";
import { Notice } from "@/components/notice";
import { PlateLayout } from "@/components/plate-layout";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PlateLayout>
      <Notice title="There's no page here" actions={<LinkButton href="/">Go to Readmoth</LinkButton>}>
        <p>The link may be old or cut short. If someone sent it to you, ask them for it again.</p>
      </Notice>
    </PlateLayout>
  );
}
