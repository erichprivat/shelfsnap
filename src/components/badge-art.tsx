import { useId, type ReactNode } from "react";

/**
 * Badge medallions, one per art movement. Each is drawn on a 100×100 canvas and clipped to a
 * circle; the tier shows as the rim (bronze, silver, gold). Locked badges are greyed out by the
 * caller, so the art stays the same picture the reader is working towards.
 */
const RIM = ["#8b8377", "#a8703a", "#b9bcc2", "#d8b04a"] as const;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function art(id: string, uid: string): ReactNode {
  switch (id) {
    case "noir":
      return (
        <>
          <rect width="100" height="100" fill="#121212" />
          {range(7).map((i) => (
            <rect key={i} x="-20" y={8 + i * 13} width="160" height="5" fill="#e9e2cf" opacity="0.8" transform="rotate(-18 50 50)" />
          ))}
          <ellipse cx="50" cy="70" rx="26" ry="5" fill="#121212" />
          <path d="M34 70 Q36 50 50 49 Q64 50 66 70 Z" fill="#121212" />
          <rect x="34" y="63" width="32" height="4" fill="#b3261e" />
          <path d="M40 100 Q42 76 50 74 Q58 76 60 100 Z" fill="#121212" />
        </>
      );
    case "constructivist":
      return (
        <>
          <rect width="100" height="100" fill="#efe4cc" />
          <path d="M-5 105 L105 20 L105 60 L30 105 Z" fill="#c8281e" />
          <circle cx="34" cy="36" r="17" fill="#141414" />
          <rect x="44" y="10" width="9" height="70" fill="#141414" transform="rotate(35 48 45)" />
          <rect x="58" y="62" width="30" height="6" fill="#141414" transform="rotate(-38 73 65)" />
          <rect x="63" y="73" width="22" height="6" fill="#efe4cc" transform="rotate(-38 74 76)" />
        </>
      );
    case "gothic":
      return (
        <>
          <rect width="100" height="100" fill="#1c1a34" />
          <circle cx="50" cy="40" r="22" fill="#efe3b4" />
          <circle cx="56" cy="35" r="4" fill="#ddd09a" />
          <path d="M22 100 L22 52 Q22 22 50 12 Q78 22 78 52 L78 100 Z" fill="none" stroke="#0d0c1a" strokeWidth="7" />
          <path d="M50 100 L50 46" stroke="#0d0c1a" strokeWidth="4" />
          <path d="M28 100 L28 60 Q28 46 39 42 Q50 46 50 60 M50 60 Q50 46 61 42 Q72 46 72 60 L72 100" fill="none" stroke="#0d0c1a" strokeWidth="3" />
          <circle cx="50" cy="30" r="7" fill="none" stroke="#0d0c1a" strokeWidth="3" />
          <rect x="0" y="88" width="100" height="12" fill="#0d0c1a" />
        </>
      );
    case "nouveau":
      return (
        <>
          <rect width="100" height="100" fill="#ece0bf" />
          <circle cx="50" cy="50" r="40" fill="none" stroke="#b8913a" strokeWidth="2.5" />
          <path d="M18 92 C20 60 40 70 38 46 C36 28 18 32 24 18" fill="none" stroke="#3f6b45" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M82 92 C80 60 60 70 62 46 C64 28 82 32 76 18" fill="none" stroke="#3f6b45" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M50 92 L50 50" stroke="#3f6b45" strokeWidth="3" />
          {range(5).map((i) => (
            <ellipse key={i} cx="50" cy="36" rx="5" ry="14" fill="#c9774f" opacity="0.9" transform={`rotate(${-60 + i * 30} 50 48)`} />
          ))}
          <circle cx="50" cy="46" r="5" fill="#b8913a" />
          <path d="M32 74 Q40 66 50 72 Q60 66 68 74" fill="none" stroke="#3f6b45" strokeWidth="2.5" />
        </>
      );
    case "retro":
      return (
        <>
          <defs>
            <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#14324a" />
              <stop offset="1" stopColor="#2e7a7a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${uid}-sky)`} />
          <circle cx="56" cy="54" r="20" fill="#e8873a" />
          <path d="M56 34 A20 20 0 0 1 56 74" fill="#cf6f2a" />
          <ellipse cx="56" cy="54" rx="36" ry="8" fill="none" stroke="#f4e1b0" strokeWidth="3" transform="rotate(-18 56 54)" />
          <path d="M22 24 L24 30 L30 32 L24 34 L22 40 L20 34 L14 32 L20 30 Z" fill="#f4e1b0" />
          <path d="M80 80 L81 84 L85 85 L81 86 L80 90 L79 86 L75 85 L79 84 Z" fill="#f4e1b0" />
          <circle cx="32" cy="80" r="1.6" fill="#f4e1b0" />
          <circle cx="80" cy="20" r="1.6" fill="#f4e1b0" />
        </>
      );
    case "rococo":
      return (
        <>
          <rect width="100" height="100" fill="#f3d9de" />
          <path d="M14 30 C14 14 34 14 32 26 C30 34 22 30 24 24" fill="none" stroke="#c49a46" strokeWidth="2.5" />
          <path d="M86 30 C86 14 66 14 68 26 C70 34 78 30 76 24" fill="none" stroke="#c49a46" strokeWidth="2.5" />
          <path d="M14 70 C14 86 34 86 32 74 C30 66 22 70 24 76" fill="none" stroke="#c49a46" strokeWidth="2.5" />
          <path d="M86 70 C86 86 66 86 68 74 C70 66 78 70 76 76" fill="none" stroke="#c49a46" strokeWidth="2.5" />
          <path d="M50 74 C30 60 28 42 40 38 C46 36 50 42 50 46 C50 42 54 36 60 38 C72 42 70 60 50 74 Z" fill="#d8566c" />
          <circle cx="50" cy="54" r="7" fill="#9e2338" />
          <circle cx="50" cy="54" r="4" fill="none" stroke="#c8495e" strokeWidth="1.2" />
        </>
      );
    case "impressionist": {
      const dabs = range(90).map((i) => {
        const x = (i * 37) % 100;
        const y = (i * 53 + Math.floor(i / 7) * 11) % 100;
        const water = y > 45;
        const palette = water ? ["#5b86b8", "#7fa7c9", "#4f7a8f", "#9fc0d6"] : ["#f1d48a", "#f6e3a8", "#e9b97a", "#c7d7e6"];
        return { x, y, c: palette[i % 4]!, r: 3 + (i % 3) };
      });
      return (
        <>
          <rect width="100" height="100" fill="#c9dbe8" />
          <rect y="46" width="100" height="54" fill="#6c95bd" />
          {dabs.map((d, i) => (
            <ellipse key={i} cx={d.x} cy={d.y} rx={d.r} ry={d.r * 0.6} fill={d.c} opacity="0.85" />
          ))}
          <circle cx="68" cy="28" r="10" fill="#f6c26b" opacity="0.95" />
          {[
            [30, 66],
            [58, 78],
            [76, 62],
          ].map(([x, y], i) => (
            <g key={i}>
              <ellipse cx={x} cy={y} rx="9" ry="3.5" fill="#4f8a52" />
              <circle cx={x! + 2} cy={y! - 2} r="2.6" fill="#f2a7b8" />
            </g>
          ))}
        </>
      );
    }
    case "ukiyoe":
      return (
        <>
          <rect width="100" height="100" fill="#eee2c6" />
          <path d="M60 64 L72 46 L84 64 Z" fill="#7b8fa6" />
          <path d="M68 52 L72 46 L76 52 Z" fill="#f7f1e2" />
          <path d="M0 100 L0 70 C12 54 22 40 38 34 C52 28 62 36 58 46 C54 54 44 50 46 44 C40 52 46 62 58 60 C68 58 78 64 100 70 L100 100 Z" fill="#1f3f73" />
          <path d="M38 34 C52 28 62 36 58 46" fill="none" stroke="#f7f1e2" strokeWidth="3" />
          {range(6).map((i) => (
            <circle key={i} cx={40 + i * 4} cy={33 - (i % 2) * 2} r="2" fill="#f7f1e2" />
          ))}
          <path d="M0 86 C20 78 40 92 60 84 C76 78 88 86 100 82" fill="none" stroke="#7fa3c7" strokeWidth="2.5" />
          <path d="M10 76 C20 66 28 62 34 64" fill="none" stroke="#7fa3c7" strokeWidth="2" />
        </>
      );
    case "poster":
      return (
        <>
          <rect width="100" height="100" fill="#f2b45a" />
          <rect y="0" width="100" height="30" fill="#f4c97c" />
          <circle cx="50" cy="56" r="20" fill="#e5603b" />
          <path d="M0 70 L24 52 L44 66 L66 46 L100 68 L100 100 L0 100 Z" fill="#2f6f73" />
          <path d="M0 82 L30 70 L56 80 L80 68 L100 76 L100 100 L0 100 Z" fill="#1d4a52" />
          <path d="M0 94 L100 90 L100 100 L0 100 Z" fill="#0f2f35" />
          <path d="M18 22 L30 20 L32 17 L34 20 L44 19 L34 22 L32 26 L30 22 Z" fill="#1d4a52" />
        </>
      );
    case "nordic":
      return (
        <>
          <rect width="100" height="100" fill="#0f2236" />
          <path d="M-5 40 C20 20 40 50 60 30 C75 16 90 30 105 22 L105 34 C90 42 75 30 60 44 C40 62 20 34 -5 52 Z" fill="#4fc79a" opacity="0.55" />
          <path d="M-5 30 C25 14 45 36 65 22 C80 12 92 22 105 16 L105 22 C92 28 80 20 65 30 C45 44 25 24 -5 38 Z" fill="#8fe0c0" opacity="0.5" />
          {[1.2, 2.4, 1.6].map((r, i) => (
            <circle key={i} cx={20 + i * 30} cy={14 + (i % 2) * 6} r={r} fill="#e8f1f5" />
          ))}
          <rect y="80" width="100" height="20" fill="#e8eef2" />
          {range(9).map((i) => {
            const x = 4 + i * 11.5;
            const h = 18 + ((i * 7) % 12);
            return <path key={i} d={`M${x} 82 L${x + 5} ${82 - h} L${x + 10} 82 Z`} fill="#16323c" />;
          })}
        </>
      );
    case "bauhaus":
      return (
        <>
          <rect width="100" height="100" fill="#efe8d8" />
          <circle cx="36" cy="38" r="22" fill="#d23a2a" />
          <rect x="50" y="40" width="36" height="36" fill="#244a9a" />
          <path d="M18 88 L40 52 L62 88 Z" fill="#f1c232" />
          <rect x="10" y="20" width="80" height="3" fill="#141414" />
          <rect x="70" y="10" width="3" height="80" fill="#141414" />
        </>
      );
    case "popart":
      return (
        <>
          <defs>
            <pattern id={`${uid}-dots`} width="6" height="6" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="1.6" fill="#e2453c" />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="#f7d73a" />
          <rect width="100" height="100" fill={`url(#${uid}-dots)`} />
          <path d="M14 22 H86 V64 H48 L34 80 L36 64 H14 Z" fill="#fff" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
          <text x="50" y="52" textAnchor="middle" fontFamily="Impact, 'Arial Black', sans-serif" fontWeight="900" fontSize="24" fill="#111">
            WOW!
          </text>
        </>
      );
    case "deco":
      return (
        <>
          <rect width="100" height="100" fill="#111" />
          {range(13).map((i) => (
            <path key={i} d={`M50 92 L${50 + 80 * Math.cos(Math.PI + (i * Math.PI) / 12)} ${92 + 80 * Math.sin(Math.PI + (i * Math.PI) / 12)}`} stroke="#c9a24a" strokeWidth={i % 2 ? 1 : 2.4} />
          ))}
          {[38, 28, 18].map((r) => (
            <path key={r} d={`M${50 - r} 92 A${r} ${r} 0 0 1 ${50 + r} 92`} fill="#111" stroke="#c9a24a" strokeWidth="2" />
          ))}
          <path d="M50 92 L46 70 L50 58 L54 70 Z" fill="#c9a24a" />
          <rect x="0" y="90" width="100" height="10" fill="#c9a24a" />
          <path d="M30 18 H70 M36 24 H64 M42 30 H58" stroke="#c9a24a" strokeWidth="2" />
        </>
      );
    case "neoclassical":
      return (
        <>
          <rect width="100" height="100" fill="#ece9e2" />
          <path d="M20 80 C8 60 12 34 30 20" fill="none" stroke="#6d7d48" strokeWidth="2.5" />
          <path d="M80 80 C92 60 88 34 70 20" fill="none" stroke="#6d7d48" strokeWidth="2.5" />
          {range(6).map((i) => (
            <g key={i}>
              <ellipse cx={14 + i * 0.8} cy={70 - i * 9} rx="3" ry="6" fill="#7f9152" transform={`rotate(${-40 + i * 8} ${14 + i} ${70 - i * 9})`} />
              <ellipse cx={86 - i * 0.8} cy={70 - i * 9} rx="3" ry="6" fill="#7f9152" transform={`rotate(${40 - i * 8} ${86 - i} ${70 - i * 9})`} />
            </g>
          ))}
          <rect x="36" y="30" width="28" height="5" fill="#b9b2a3" />
          <rect x="38" y="26" width="24" height="4" fill="#cfc8b8" />
          <rect x="40" y="35" width="20" height="40" fill="#d9d3c4" />
          {range(4).map((i) => (
            <rect key={i} x={42.5 + i * 4.5} y="36" width="1.4" height="38" fill="#b9b2a3" />
          ))}
          <rect x="35" y="75" width="30" height="5" fill="#b9b2a3" />
          <rect x="32" y="80" width="36" height="4" fill="#a9a293" />
        </>
      );
    default:
      return <rect width="100" height="100" fill="#8b8377" />;
  }
}

export function BadgeArt({ id, tier = 1, size = 96, locked = false, className = "" }: { id: string; tier?: number; size?: number; locked?: boolean; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const rim = RIM[locked ? 0 : Math.min(3, Math.max(1, tier))];
  return (
    <svg
      viewBox="-8 -8 116 116"
      width={size}
      height={size}
      aria-hidden
      className={`shrink-0 ${locked ? "opacity-35 grayscale" : ""} ${className}`}
    >
      <defs>
        <clipPath id={`${uid}-clip`}>
          <circle cx="50" cy="50" r="48" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${uid}-clip)`}>{art(id, uid)}</g>
      <circle cx="50" cy="50" r="49.5" fill="none" stroke={rim} strokeWidth={tier >= 3 && !locked ? 4 : 3} />
      {tier >= 2 && !locked && <circle cx="50" cy="50" r="54" fill="none" stroke={rim} strokeWidth="1.2" />}
      {tier >= 3 && !locked && <circle cx="50" cy="50" r="56.5" fill="none" stroke={rim} strokeWidth="0.8" strokeDasharray="2 2" />}
    </svg>
  );
}
