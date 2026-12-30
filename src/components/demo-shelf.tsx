import type { ReadingStatus } from "@/db/schema";
import type { Genre } from "@/lib/genre";
import { Spine } from "./spine";

const BOOKS: [title: string, author: string, pages: number, genre: Genre, status: ReadingStatus][] = [
  ["Middlemarch", "George Eliot", 880, "lit", "read"],
  ["Sult", "Knut Hamsun", 230, "lit", "read"],
  ["Piranesi", "Susanna Clarke", 272, "fan", "reading"],
  ["The Left Hand of Darkness", "Ursula K. Le Guin", 304, "sci", "read"],
  ["Stoner", "John Williams", 288, "lit", "want_to_read"],
  ["Beloved", "Toni Morrison", 324, "lit", "read"],
  ["Kristin Lavransdatter", "Sigrid Undset", 1124, "his", "want_to_read"],
  ["The Remains of the Day", "Kazuo Ishiguro", 258, "lit", "read"],
  ["Moby-Dick", "Herman Melville", 720, "cla", "read"],
  ["Pachinko", "Min Jin Lee", 496, "his", "want_to_read"],
  ["Orlando", "Virginia Woolf", 333, "lit", "read"],
  ["The Summer Book", "Tove Jansson", 172, "lit", "read"],
  ["Austerlitz", "W. G. Sebald", 298, "lit", "want_to_read"],
];

/** The spine the check below the drawer is about. */
const TO_CHECK = 7;

/** For the landing page: a drawer of spines as the photo review shows them, with one left to check. */
export function DemoShelf() {
  return (
    <figure className="drawer flex min-w-0 flex-col gap-4 select-none sm:p-6" aria-label="A shelf of books, catalogued from a photo">
      <div className="flex items-end gap-1 overflow-hidden" aria-hidden>
        {BOOKS.map(([title, author, pages, genre, status], i) => (
          <Spine key={title} seed={title} title={title} authors={[author]} pageCount={pages} genre={genre} status={status} no={i + 1} marked={i === TO_CHECK} />
        ))}
      </div>
      <figcaption className="tag">
        <b>Living room, shelf 2</b>
        {BOOKS.length - 1} books matched, 1 to check
      </figcaption>
    </figure>
  );
}
