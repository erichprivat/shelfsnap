import { GENRES, type Genre } from "./genre";

/**
 * Every reader has a moth, drawn from what they have finished: the genre they read most sets the wing
 * shape, their genres become bands in proportion, each language is a pair of eyespots, and more books
 * mean more detail. With nothing read the wings are blank.
 */
export type MothSpec = {
  /** Finished books per genre. */
  genres: Partial<Record<Genre, number>>;
  /** The genre that sets the wing shape. Kept apart from the counts so one book can't flip it. */
  lead: Genre | null;
  /** Languages read in, 1–4. */
  languages: number;
  /** Distinct books finished. */
  read: number;
  /** Varies the pattern between readers with the same reading. */
  seed: number;
};

export const BLANK_MOTH: MothSpec = { genres: {}, lead: null, languages: 1, read: 0, seed: 1 };

const INK = "#0a0c0b";
type Outline = [angle: number, reach: number][];
/** Wave: how many ripples a band has, how deep, and whether they are zigzags. */
type Shape = { fore: Outline; hind: Outline; wave: [number, number, number?] };

const SHAPES: Record<Genre, Shape> = {
  lit: {
    fore: [[-60, 22], [-52, 70], [-44, 90], [-34, 95], [-20, 86], [-4, 78], [10, 66], [16, 50]],
    hind: [[-16, 48], [4, 60], [18, 68], [38, 70], [58, 64], [74, 52], [86, 34]],
    wave: [3, 0.05],
  },
  fan: {
    fore: [[-62, 24], [-53, 84], [-46, 100], [-38, 97], [-24, 78], [-8, 74], [6, 74], [15, 54]],
    hind: [[-16, 44], [4, 56], [20, 66], [42, 66], [60, 72], [68, 96], [73, 98], [79, 60], [87, 34]],
    wave: [1, 0.02],
  },
  sci: {
    fore: [[-46, 20], [-39, 86], [-31, 106], [-24, 100], [-10, 74], [4, 56], [14, 44], [18, 36]],
    hind: [[-16, 35], [4, 44], [20, 54], [40, 56], [58, 48], [76, 38], [88, 24]],
    wave: [4, 0.05, 1],
  },
  cla: {
    fore: [[-58, 26], [-50, 74], [-40, 88], [-26, 90], [-10, 86], [6, 78], [16, 58]],
    hind: [[-16, 51], [4, 64], [20, 74], [40, 76], [60, 70], [76, 56], [88, 36]],
    wave: [0, 0],
  },
  his: {
    fore: [[-56, 22], [-48, 78], [-40, 96], [-30, 92], [-16, 82], [0, 78], [12, 66], [18, 48]],
    hind: [[-16, 48], [4, 60], [18, 70], [34, 72], [50, 66], [64, 70], [78, 54], [88, 32]],
    wave: [8, 0.022],
  },
  cri: {
    fore: [[-50, 22], [-43, 80], [-35, 97], [-26, 92], [-12, 76], [2, 66], [14, 50]],
    hind: [[-16, 44], [4, 56], [18, 70], [38, 74], [58, 66], [74, 50], [86, 30]],
    wave: [2, 0.06],
  },
  hor: {
    fore: [[-60, 22], [-51, 80], [-44, 92], [-37, 74], [-29, 92], [-19, 68], [-7, 82], [4, 62], [16, 48]],
    hind: [[-16, 43], [2, 58], [14, 74], [25, 56], [40, 74], [51, 55], [66, 68], [77, 44], [88, 28]],
    wave: [5, 0.07, 1],
  },
  rom: {
    fore: [[-66, 28], [-56, 74], [-44, 90], [-30, 96], [-14, 90], [2, 76], [16, 52]],
    hind: [[-16, 48], [4, 62], [22, 67], [42, 62], [58, 52], [74, 40], [88, 24]],
    wave: [2, 0.03],
  },
  poe: {
    fore: [[-56, 20], [-47, 80], [-39, 100], [-32, 92], [-18, 72], [-2, 62], [14, 48]],
    hind: [[-16, 42], [4, 52], [24, 56], [44, 58], [57, 74], [66, 97], [72, 101], [79, 62], [87, 30]],
    wave: [2, 0.09],
  },
  com: {
    fore: [[-54, 24], [-47, 84], [-36, 91], [-22, 93], [-7, 88], [5, 88], [16, 56]],
    hind: [[-16, 50], [6, 68], [24, 78], [44, 78], [54, 60], [70, 62], [86, 34]],
    wave: [5, 0.05, 1],
  },
  bio: {
    fore: [[-58, 24], [-49, 82], [-41, 90], [-32, 80], [-20, 90], [-8, 78], [6, 82], [17, 52]],
    hind: [[-16, 48], [4, 64], [18, 60], [32, 74], [48, 63], [62, 67], [76, 48], [88, 30]],
    wave: [5, 0.03],
  },
  non: {
    fore: [[-58, 20], [-48, 68], [-38, 84], [-26, 84], [-10, 76], [6, 68], [16, 48]],
    hind: [[-16, 43], [4, 54], [20, 62], [42, 62], [62, 56], [78, 44], [88, 28]],
    wave: [6, 0.03, 1],
  },
};

export function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A small seeded random generator (mulberry32): the same book or reader always draws the same. */
function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far a wing reaches at an angle, eased between its outline points. */
function reach(points: Outline, angle: number) {
  for (let i = 1; i < points.length; i++) {
    const [b, q] = points[i]!;
    if (angle > b) continue;
    const [a, r] = points[i - 1]!;
    const u = (angle - a) / (b - a);
    return r + (q - r) * (u * u * (3 - 2 * u) * 0.6 + u * 0.4);
  }
  return points.at(-1)![1];
}

const polar = (o: [number, number], angle: number, r: number) =>
  [o[0] + r * Math.cos((angle * Math.PI) / 180), o[1] + r * Math.sin((angle * Math.PI) / 180)].map((v) => Math.round(v * 10) / 10) as [number, number];

/** A closed path from the wing's root around its edge, scaled by `k`, rippled, and optionally scalloped. */
function outline(points: Outline, o: [number, number], k: number, step: number, wave: Shape["wave"] = [0, 0], phase = 0, fringe = 0) {
  const from = points[0]![0];
  const to = points.at(-1)![0];
  let d = `M${o}`;
  for (let a = from; a <= to + 0.01; a += step) {
    const u = (a - from) / (to - from);
    let s = Math.sin(u * Math.PI * 2 * wave[0] + phase);
    if (wave[2]) s = Math.asin(s) * 0.64;
    let r = reach(points, a) * (k + (k < 1 ? wave[1] * s : 0));
    if (fringe) r *= 1 + fringe * (Math.abs(Math.sin(u * Math.PI * 9)) - 1);
    d += `L${polar(o, a, Math.max(r, 2))}`;
  }
  return `${d}Z`;
}

/** Shares `n` bands among genres in proportion, interleaved so the colours alternate. */
export function allotBands(genres: [Genre, number][], n: number): Genre[] {
  const total = genres.reduce((s, [, c]) => s + c, 0);
  const given = genres.map(() => 0);
  return Array.from({ length: total ? n : 0 }, (_, i) => {
    let best = 0;
    let owed = -Infinity;
    genres.forEach(([, c], j) => {
      const v = (c / total) * (i + 1) - given[j]!;
      if (v > owed) {
        owed = v;
        best = j;
      }
    });
    given[best]!++;
    return genres[best]![0];
  });
}

const path = (d: string, fill: string, more = "") => `<path d="${d}" fill="${fill}"${more}/>`;

export type MothDrawing = { viewBox: string; body: string };

/** The moth as SVG markup, everything inside the <svg>. `detail` "small" is for avatars, where fine lines would smear. */
export function drawMoth(spec: MothSpec, id: string, detail: "full" | "small" = "full"): MothDrawing {
  const small = detail === "small";
  const { read: n, languages, seed } = spec;
  const random = rng(seed * 7919);
  const lg = Math.log2(n + 1);
  const genres = (Object.entries(spec.genres) as [Genre, number][]).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  const lead = spec.lead ?? genres[0]?.[0] ?? "cla";
  const second = GENRES[(genres.find(([g]) => g !== lead) ?? genres[0] ?? [lead])[0]];
  const third = GENRES[(genres.filter(([g]) => g !== lead)[1] ?? genres[0] ?? [lead])[0]];
  const shape = SHAPES[lead];
  const scale = 0.8 + 0.2 * Math.min(1, lg / 7.5);
  const phase = random() * 6;
  const bands = n ? Math.min(small ? 3 : 9, Math.max(1, Math.round(lg * 1.05))) : 0;
  const sequence = allotBands(genres.length ? genres : [[lead, 1]], bands);
  const fringe = n >= 80 && !small ? 0.045 : 0;
  const rings = Math.floor(lg / 2.2);
  const step = small ? 5 : 2.5;

  const wing = (points: Outline, o: [number, number], kind: "f" | "h") => {
    const full = outline(points, o, 1, fringe ? 1.5 : step, [0, 0], 0, fringe);
    if (!n) return path(full, "var(--blank)", ` stroke="var(--ink)" stroke-width="${small ? 5 : 1.6}" stroke-linejoin="round"`);
    const clip = `${id}${kind}`;
    let s = `<clipPath id="${clip}"><path d="${full}"/></clipPath>`;
    s += path(full, kind === "h" && lead === "cri" ? GENRES.cri.pale : GENRES[lead].deep);
    s += `<g clip-path="url(#${clip})">`;
    const root = 0.2;
    const gap = (0.9 - root) / Math.max(bands, 1);
    sequence.forEach((g, i) => {
      const k = 0.9 - i * gap;
      const colours = GENRES[g];
      const flip = (i + (kind === "h" ? 1 : 0)) % 2 === 1;
      s += path(outline(points, o, k, step, shape.wave, phase), flip ? colours.deep : colours.pale);
      if (small) return;
      s += path(outline(points, o, k - gap * 0.34, step, shape.wave, phase), flip ? colours.pale : colours.deep);
      if (lg > 5 && i % 2 === 0) {
        s += path(outline(points, o, k - gap * 0.5, step, shape.wave, phase), INK);
        s += path(outline(points, o, k - gap * 0.62, step, shape.wave, phase), colours.deep);
      }
    });
    s += path(outline(points, o, root * 0.9, step), INK);
    const from = points[0]![0];
    const span = points.at(-1)![0] - from;
    if (!small && n >= 8) {
      const veins = Math.round(2 + lg * 0.9);
      let d = "";
      for (let i = 1; i <= veins; i++) d += `M${o}L${polar(o, from + (span * i) / (veins + 1), 130)}`;
      s += `<path d="${d}" stroke="${INK}" stroke-width=".9" opacity=".55"/>`;
      if (n >= 40) {
        for (let i = 0; i <= veins; i++) {
          const a = from + (span * (i + 0.5)) / (veins + 1);
          const [x, y] = polar(o, a, reach(points, a) * 0.945);
          s += `<circle cx="${x}" cy="${y}" r="${(1 + lg * 0.16).toFixed(1)}" fill="${second.pale}"/>`;
        }
      }
    }
    s += "</g>";
    const eyes = n < 5 ? 0 : kind === "h" ? Math.ceil(languages / 2) : Math.floor(languages / 2);
    for (let e = 0; e < eyes; e++) {
      const a = kind === "h" ? (eyes > 1 ? 24 + e * 34 : 40) : eyes > 1 ? -34 + e * 30 : -26;
      const radius = (small ? 10 : 5 + lg * 0.95) * (kind === "h" ? 1 : 0.86) * (e ? 0.78 : 1);
      const [x, y] = polar(o, a, reach(points, a) * 0.62);
      const colours = small ? [INK, second.pale, INK] : [INK, second.pale, third.deep, third.pale, INK].slice(0, 2 + rings).concat(rings < 3 ? [INK] : []);
      colours.forEach((c, i) => (s += `<circle cx="${x}" cy="${y}" r="${(radius * (1 - i / (colours.length + 0.35))).toFixed(1)}" fill="${c}"/>`));
      if (!small) s += `<circle cx="${(x - radius * 0.1).toFixed(1)}" cy="${(y - radius * 0.12).toFixed(1)}" r="${(radius * 0.09 + 0.3).toFixed(1)}" fill="#fff"/>`;
    }
    return s;
  };

  let antenna = `<path d="M2 -27C6 -46 18 -58 38 -64" fill="none" stroke="var(--ink)" stroke-width="${small ? 4 : 1.8}"/>`;
  if (!small && n) {
    const barbs = Math.round(lg * 2.2);
    let d = "";
    for (let i = 1; i <= barbs; i++) {
      const u = 0.18 + (0.8 * i) / barbs;
      const v = 1 - u;
      const x = v * v * v * 2 + 3 * v * v * u * 6 + 3 * v * u * u * 18 + u * u * u * 38;
      const y = -(v * v * v * 27 + 3 * v * v * u * 46 + 3 * v * u * u * 58 + u * u * u * 64);
      const h = (2 + lg * 1.1) * Math.sin(Math.PI * (u * 0.8 + 0.15));
      const at = `${x.toFixed(1)} ${y.toFixed(1)}`;
      d += `M${at}l${(-h * 0.35).toFixed(1)} ${(-h).toFixed(1)}M${at}l${(h * 0.9).toFixed(1)} ${(h * 0.45).toFixed(1)}`;
    }
    antenna += `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="1.1"/>`;
  }

  const half = `${antenna}${wing(shape.hind, [3, -5], "h")}${wing(shape.fore, [3, -12], "f")}`;
  const bodyFill = n ? INK : "var(--blank)";
  const line = small && n ? "" : ` stroke="var(--ink)" stroke-width="${small ? 5 : 1.6}"`;
  let body = `<path d="M0 -4C8 0 7.5 26 0 50C-7.5 26 -8 0 0 -4Z" fill="${bodyFill}"${line}/>`;
  if (n && !small) {
    for (let i = 0; i < Math.min(6, Math.round(lg * 0.8)); i++) {
      const x = 5.6 - i * 0.75;
      body += `<path d="M${-x} ${6 + i * 6}H${x}" stroke="${GENRES[sequence[i % sequence.length]!].pale}" stroke-width="2"/>`;
    }
  }
  body += `<ellipse cy="-9" rx="8" ry="12" fill="${bodyFill}"${line}/><circle cy="-24" r="${small ? 9 : 6}" fill="var(--pin)"/>`;

  // The left half is the right half mirrored, so it is only described once.
  const drawing = `<g transform="scale(${scale.toFixed(3)})"><g id="${id}w">${half}</g><use href="#${id}w" transform="scale(-1 1)"/>${body}</g>`;
  return { viewBox: lead === "fan" || lead === "poe" ? "-104 -92 208 184" : "-104 -76 208 148", body: drawing };
}

/** A drawn cover's pattern: bands and an eyespot in the genre's two colours, on a 100×150 canvas. */
export function drawCover(seed: number, genre: Genre, colours: [deep: string, pale: string]) {
  const random = rng(seed);
  const [cw, cd, zigzag] = SHAPES[genre].wave;
  const pick = seed >>> 3;
  const o: [number, number] = [-6, 152];
  const points: Outline = [
    [-95, 140 + random() * 24],
    [-72, 130 + random() * 50],
    [-45, 120 + random() * 45],
    [-20, 95 + random() * 40],
    [5, 90 + random() * 30],
  ];
  const n = 3 + (pick % 5);
  const gap = 0.8 / n;
  const phase = random() * 6;
  const wave: Shape["wave"] = [cw * (0.7 + random() * 0.8), cd * (0.5 + random()), zigzag];
  const first = pick % 3 ? 1 : 0;
  let s = `<rect width="100" height="150" fill="${colours[first ? 0 : 1]}"/>`;
  for (let i = 0; i < n; i++) {
    const k = 0.92 - i * gap;
    s += path(outline(points, o, k, 5, wave, phase), colours[(i + first) % 2]!);
    s += path(outline(points, o, k - gap * (0.45 + 0.3 * random()), 5, wave, phase), i % 2 ? colours[(i + first + 1) % 2]! : INK);
  }
  const x = Math.round(48 + random() * 30);
  const y = Math.round(92 + random() * 36);
  const r = 11 + random() * 15;
  for (const [fill, k] of [[INK, 1], [colours[1], 0.84], [colours[0], 0.6], [INK, 0.36]] as const) s += `<circle cx="${x}" cy="${y}" r="${(r * k).toFixed(1)}" fill="${fill}"/>`;
  return pick % 2 ? `<g transform="matrix(-1 0 0 1 100 0)">${s}</g>` : s;
}
