import type { Challenge } from "@/domain/challenges";
import { squaresToFill } from "@/domain/bingo-categories";
import { plural } from "@/lib/labels";

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** What someone is being asked to join: the goal, the dates, and which books count. */
export function joinSummary(c: Pick<Challenge, "kind" | "target" | "card" | "startsOn" | "endsOn"> & { theme?: string | null }, today: string, onList = 0) {
  const dates = `from ${day(c.startsOn)} to ${day(c.endsOn)}`;
  const books = plural(c.target ?? 0, "book");
  const already = today > c.startsOn;
  switch (c.kind) {
    case "bingo":
      return `A bingo card with ${plural(squaresToFill(c.card ?? []), "square")} to fill ${dates}. Each square asks for a kind of book.${already ? " Books you've finished since it started can go on your card." : ""}`;
    case "shelf":
      return `Read ${books} ${dates}. Only books you already owned when it started count.`;
    case "theme":
      return `Read ${books} that fit the theme ${dates}.${already ? " Ones you've finished since it started count too." : ""}`;
    case "list":
      return `Read ${c.target === onList ? (onList === 1 ? "the book" : `all ${onList} books`) : `any ${c.target} of ${onList} books`} on a reading list ${dates}.${already ? " Ones you've finished since it started count too." : ""}`;
    case "custom":
      return `Read ${books} ${dates}. What counts: ${c.theme}.${already ? " Ones you've finished since it started count too." : ""}`;
    default:
      return `Read ${books} ${dates}.${already ? " Books you've finished since it started count too." : ""}`;
  }
}

/** "Ada, Bo and 2 more are in." Readers who haven't added a name are only counted. */
export function whoIsIn(names: string[]) {
  if (names.length === 0) return "Nobody has joined yet.";
  const known = names.filter((n) => n !== "A reader");
  if (known.length === 0) return `${plural(names.length, "reader")} ${names.length === 1 ? "is" : "are"} in.`;
  if (names.length === 1) return `${known[0]} is in.`;
  const shown = known.length === names.length && names.length <= 4 ? known : known.slice(0, 3);
  const more = names.length - shown.length;
  const all = more ? [...shown, `${more} more`] : shown;
  return `${all.slice(0, -1).join(", ")} and ${all.at(-1)} are in.`;
}
