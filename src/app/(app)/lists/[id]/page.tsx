import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { DomainError } from "@/domain/errors";
import { todayUtc } from "@/domain/dates";
import { markShareSeen, sharesOf, visibleList } from "@/domain/list-shares";
import { friendsOverview } from "@/domain/friends";
import { hasBooks } from "@/domain/library";
import { listBooks, listGoal, listProgress } from "@/domain/lists";
import { LibraryTabs } from "@/components/section-tabs";
import { genreOf } from "@/lib/genre";
import { SOURCE_NAME } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { FriendView, ListEditor } from "./list-editor";

export async function generateMetadata({ params }: PageProps<"/lists/[id]">): Promise<Metadata> {
  const user = await requireUser();
  const found = await visibleList(db, user.id, (await params).id).catch(() => null);
  return { title: found?.list.name ?? "List" };
}

export default async function ListPage({ params }: PageProps<"/lists/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const { list, from, fromHandle, fromMoth } = await visibleList(db, user.id, id).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  if (from) await markShareSeen(db, user.id, id);
  const shares = from ? [] : await sharesOf(db, user.id, id);
  const friends = from ? [] : (await friendsOverview(db, user.id)).friends;
  const ids = list.items.map((it) => it.workId);
  const books = await listBooks(db, user.id, ids);
  const progress = listProgress(ids, books);
  const items = list.items.map((it) => ({
    workId: it.workId,
    title: it.work.title,
    authors: it.work.authors,
    year: it.work.firstPublishYear,
    coverUrl: it.work.editions.find((e) => e.coverUrl)?.coverUrl ?? null,
    genre: genreOf({ title: it.work.title, year: it.work.firstPublishYear, subjects: it.work.subjects }),
    ...books.get(it.workId)!,
  }));
  const today = todayUtc();
  return (
    <div className="flex flex-col gap-8">
      <LibraryTabs current="/lists" />
      {from ? (
        <FriendView list={{ id: list.id, name: list.name, description: list.description }} items={items} progress={progress} from={from} fromHandle={fromHandle} fromMoth={fromMoth} />
      ) : (
        <>
          {list.importedFrom && <p className="-mb-6 text-[15px] text-ink-2">From your {SOURCE_NAME[list.importedFrom]} shelves</p>}
          <ListEditor
          list={{ id: list.id, name: list.name, description: list.description, shareSlug: list.shareSlug }}
          items={items}
          progress={progress}
          goal={listGoal(list, progress, today)}
          shares={shares}
          friends={friends}
          canPick={await hasBooks(db, user.id)}
          goalInput={{ hasGoal: list.hasGoal, target: list.goalTarget, dueOn: list.dueOn }}
          today={today}
          />
        </>
      )}
    </div>
  );
}
