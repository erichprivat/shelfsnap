import type { Metadata } from "next";
import { PageHead } from "@/components/ui";
import { safeNext } from "@/lib/next-path";
import { requireUser } from "@/server/auth";
import { FeedbackForm } from "./feedback-form";

export const metadata: Metadata = { title: "Feedback" };

export default async function FeedbackPage({ searchParams }: PageProps<"/feedback">) {
  await requireUser();
  const from = (await searchParams).from;
  // Only a page of ours: the link back must not lead anywhere else.
  const path = safeNext(from, "");
  const page = path && !path.startsWith("/feedback") ? path : null;
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <PageHead title="What should be better?">
        A bug, a misread spine, a confusing screen, something you miss. Every message is read, and answers come to your email.
      </PageHead>
      <FeedbackForm page={page} />
    </div>
  );
}
