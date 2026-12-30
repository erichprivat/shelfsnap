import { FinishSheetHost } from "@/components/finish-sheet";
import { GuideFrame } from "@/components/guide-link";
import { TabBar, TopNav } from "@/components/nav";
import { db } from "@/db";
import { mothOf } from "@/domain/moths";
import { guideIsOpen } from "@/domain/onboarding";
import { requireUser } from "@/server/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [moth, guideOpen] = await Promise.all([mothOf(db, user.id), guideIsOpen(db, user.id)]);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-ink focus:px-4 focus:py-3 focus:font-semibold focus:text-paper">
        Skip to content
      </a>
      <TopNav self={{ moth }} />
      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 pt-4 pb-28 outline-none sm:px-6 lg:pt-6 lg:pb-16">
        <GuideFrame open={guideOpen}>{children}</GuideFrame>
      </main>
      <TabBar />
      <FinishSheetHost />
    </div>
  );
}
