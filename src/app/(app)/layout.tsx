import { signOutAction } from "@/app/actions/account";
import { FinishSheetHost } from "@/components/finish-sheet";
import { MobileNav, SideNav } from "@/components/nav";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { plateOf, readerName } from "@/domain/profile";
import { requireUser } from "@/server/auth";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const me = await db.query.user.findFirst({ where: eq(userTable.id, user.id) });
  const self = { email: user.email, name: me ? readerName(me) : user.email, handle: me?.handle ?? null, plate: me ? plateOf(me) : null };
  return (
    <div className="flex min-h-dvh">
      <SideNav self={self} signOut={signOutAction} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav self={self} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-8 lg:px-12 lg:pt-12 lg:pb-16">{children}</main>
      </div>
      <FinishSheetHost />
    </div>
  );
}
