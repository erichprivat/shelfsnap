import { drawCreature } from "@/lib/creature";

/** Below this width the fine lines smear, so the simpler drawing is used. */
const SMALL = 60;

/** A badge: a creature that grows with each level. Not earned yet, only its shape shows. */
export function BadgeArt({ id, tier = 1, size = 96, locked = false, className = "" }: { id: string; tier?: number; size?: number; locked?: boolean; className?: string }) {
  return (
    <svg
      viewBox="-104 -104 208 208"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: drawCreature(id, tier, { small: size < SMALL, locked: locked || tier === 0 }) }}
    />
  );
}
