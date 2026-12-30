import { GENRES, type Genre } from "@/lib/genre";

/** Each badge's colours. There are more badges than genres, so related ones share. */
const BADGE_GENRE: Record<string, Genre> = {
  noir: "cri",
  constructivist: "cri",
  gothic: "cri",
  nouveau: "fan",
  retro: "sci",
  popart: "sci",
  rococo: "his",
  impressionist: "lit",
  ukiyoe: "lit",
  nordic: "lit",
  poster: "non",
  bauhaus: "non",
  deco: "cla",
  neoclassical: "cla",
};

/** A badge: the eyespot from a moth's wing, with one more pair of rings for each level. Not earned yet, it's an outline. */
export function BadgeArt({ id, tier = 1, size = 96, locked = false, className = "" }: { id: string; tier?: number; size?: number; locked?: boolean; className?: string }) {
  const genre = BADGE_GENRE[id] ?? "lit";
  const g = GENRES[genre];
  // Crime's deep colour is close to black: outermost it would vanish on a dark page.
  const [outer, inner] = genre === "cri" ? [g.pale, g.deep] : [g.deep, g.pale];
  const rings = Math.min(3, Math.max(0, tier)) * 2;
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden>
      {locked || rings === 0 ? (
        <circle r="46" fill="none" stroke="var(--ink-2)" strokeWidth="3" strokeDasharray="3 6" />
      ) : (
        <>
          {Array.from({ length: rings }, (_, i) => (
            <circle key={i} r={(48 * (1 - i / (rings + 0.8))).toFixed(1)} fill={i === rings - 1 ? "#0a0c0b" : i % 2 ? inner : outer} />
          ))}
          <circle cx="-4" cy="-5" r="2.5" fill="#ffffff" />
        </>
      )}
    </svg>
  );
}
