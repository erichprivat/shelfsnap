/** The right half of the moth: an open page for a forewing, a hindwing and an antenna. */
const FOREWING = "M8 -14L70 -42C62 -28 60 -10 62 4L8 22Z";
const HINDWING = "M8 30L54 15C53 36 40 50 20 57L8 46Z";
const EYESPOT = " M31.5 25.5a8 8 0 1 0 .01 0Z";
const ANTENNA = "M5 -29C8 -47 22 -58 46 -55C29 -51 18 -42 13 -25Z";

/**
 * The moth: two open pages for wings, a book's spine for a body, a pin for a head. The eyespots only
 * hold up when it is drawn large, so they are asked for with `spots`.
 */
export function Mark({ className = "", spots = false }: { className?: string; spots?: boolean }) {
  const half = (
    <>
      <path d={FOREWING} />
      <path fillRule="evenodd" d={HINDWING + (spots ? EYESPOT : "")} />
      <path d={ANTENNA} />
    </>
  );
  return (
    <svg viewBox="-72 -60 144 120" className={className} aria-hidden>
      <g fill="currentColor">
        {half}
        <g transform="scale(-1 1)">{half}</g>
        <path d="M0 -20L5.5 -10V34L0 58L-5.5 34V-10Z" />
      </g>
      <circle cy="-22" r="8.5" fill="var(--pin)" />
    </svg>
  );
}

/** Sized by its font size: set text-* on it. */
export function Wordmark({ className = "text-[1.4rem]" }: { className?: string }) {
  return (
    <span className={`display inline-flex items-center gap-[0.22em] leading-none! tracking-[-0.035em]! [font-stretch:125%]! ${className}`}>
      <Mark className="h-[1.25em] w-auto" />
      readmoth
    </span>
  );
}
