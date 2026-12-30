import Link from "next/link";
import type { MemberProgress, Progress } from "@/domain/challenges";
import { ReaderMoth } from "@/components/reader-moth";
import { ProgressBar } from "@/components/ui";

const LANES = 3;
/** How much of the track a moth takes up on a phone, in percent. */
const GAP = 10;
/** More moths than this and nobody can be told apart. */
const RACING = 12;

/** Everyone in the challenge as their moth, as far along the ruler as they've read. */
export function Race({ members, me, goal, title }: { members: MemberProgress[]; me: MemberProgress | null; goal: number; title: string }) {
  const front = members.slice(0, RACING);
  const racing = me && !front.includes(me) ? [...front.slice(0, -1), me] : front;
  // Moths at the same mark stack upwards instead of hiding each other.
  const lastIn: number[] = [];
  const placed = [...racing]
    .map((m) => ({ m, at: goal > 0 ? Math.min(1, m.progress.done / goal) * 100 : 0 }))
    .sort((a, b) => a.at - b.at || Number(b.m === me) - Number(a.m === me))
    .map(({ m, at }) => {
      let lane = 0;
      while (lane < LANES - 1 && lastIn[lane] !== undefined && at - lastIn[lane]! < GAP) lane++;
      lastIn[lane] = at;
      return { m, at, lane };
    });
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));
  return (
    <div className="max-w-xl px-4 sm:px-5">
      <div className="relative mx-[1%]" style={{ height: `${lanes * 2.5}rem` }} aria-hidden>
        {placed.map(({ m, at, lane }) => (
          <span key={m.userId} className="absolute -ml-5 block" style={{ left: `${at}%`, bottom: `${lane * 2.5}rem` }}>
            <ReaderMoth moth={m.moth} size={40} />
          </span>
        ))}
      </div>
      <ProgressBar done={me?.progress.done ?? members[0]?.progress.done ?? 0} goal={goal} label={title} />
    </div>
  );
}

const SHOWN = 50;

/** The same race in words, furthest first. */
export function Members({ members, meId, text }: { members: MemberProgress[]; meId: string; text: (p: Progress) => string }) {
  if (members.length === 0) return <p className="text-[17px]">Nobody has joined yet.</p>;
  return (
    <ol className="flex flex-col gap-1">
      {members.slice(0, SHOWN).map((m) => {
        const mine = m.userId === meId;
        return (
          <li key={m.userId} className={`flex min-h-12 items-center gap-3 px-3 ${mine ? "bg-paper" : ""}`}>
            <ReaderMoth moth={m.moth} size={32} />
            {m.handle && !mine ? (
              <Link href={`/u/${m.handle}`} className="flex min-h-11 min-w-0 flex-1 items-center font-semibold hover:underline">
                <span className="truncate">{m.name}</span>
              </Link>
            ) : (
              <span className="min-w-0 flex-1 truncate font-semibold">{mine ? "You" : m.name}</span>
            )}
            <span className="data shrink-0">{text(m.progress)}</span>
          </li>
        );
      })}
      {members.length > SHOWN && <li className="px-3 pt-2 text-[15px] text-ink-2">And {members.length - SHOWN} more.</li>}
    </ol>
  );
}
