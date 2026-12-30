import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/card";
import { lastDevMagicLink } from "@/server/email";

export const metadata: Metadata = { title: "Check your email" };

export default async function CheckEmail({ searchParams }: PageProps<"/sign-in/check-email">) {
  const { email } = await searchParams;
  const address = typeof email === "string" ? email : "";
  const devLink = address ? lastDevMagicLink(address) : null;
  return (
    <Card>
      <p className="text-center text-sm text-ink-2">Ex libris</p>
      <h1 className="display mt-2 text-center text-3xl">Check your inbox</h1>
      <p className="mt-4 text-center text-[15px] leading-relaxed text-ink-2">
        We sent a sign-in link to <span className="text-ink">{address || "your email"}</span>. It works once and expires in 15
        minutes.
      </p>
      {devLink && (
        <div className="mt-6 border-t border-dashed border-ink-2 pt-5 text-center">
          <p className="label">Development</p>
          <a href={devLink} className="mt-2 inline-block text-sm text-pin-text underline underline-offset-4">
            Open the sign-in link
          </a>
        </div>
      )}
      <p className="mt-8 text-center text-sm text-ink-2">
        Wrong address?{" "}
        <Link href="/sign-in" className="text-ink-2 underline underline-offset-4 hover:text-ink">
          Start again
        </Link>
      </p>
    </Card>
  );
}
