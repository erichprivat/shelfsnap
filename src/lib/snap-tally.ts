import { plural } from "./labels";

type SpineState = "matched" | "ambiguous" | "unmatched" | "duplicate" | "confirmed" | "rejected";

/** How a photo turned out. Spines the reader said aren't books don't count. */
export type SnapTally = { books: number; recognised: number; owned: number };

export function snapTally(states: SpineState[]): SnapTally {
  const n = (...of: SpineState[]) => states.filter((s) => of.includes(s)).length;
  const owned = n("duplicate");
  return { books: states.length - n("rejected"), recognised: n("matched", "confirmed") + owned, owned };
}

export const addTallies = (all: SnapTally[]): SnapTally =>
  all.reduce((sum, t) => ({ books: sum.books + t.books, recognised: sum.recognised + t.recognised, owned: sum.owned + t.owned }), { books: 0, recognised: 0, owned: 0 });

/** "12 of 15 books recognised. You already have 2 of them." */
export function tallyText({ books, recognised, owned }: SnapTally) {
  if (books === 0) return "No books found";
  const head = recognised === books ? (books === 1 ? "1 book found and recognised" : `All ${plural(books, "book")} recognised`) : `${recognised} of ${plural(books, "book")} recognised`;
  if (owned === 0) return head;
  return `${head}. You may already have ${owned === recognised ? (owned === 1 ? "it" : "all of them") : `${owned} of them`}`;
}
