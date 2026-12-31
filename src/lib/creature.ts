import { GENRES, type Genre } from "./genre";

/**
 * Badges are creatures from the same cabinet as the readers' moths: seen from the front, the same left and right,
 * in a genre's two colours and black, with bands that echo their outline, eyespots and one red pin. Each has three
 * stages, and grows in size, detail and standing with each.
 */
export type CreatureId = "noir" | "constructivist" | "gothic" | "nouveau" | "retro" | "rococo" | "impressionist" | "ukiyoe" | "poster" | "nordic" | "bauhaus" | "popart" | "deco" | "neoclassical";

const INK = "#0a0c0b";
const LIGHT = "#ffffff";
const PIN = "var(--pin)";

/** A point of an outline; a third value makes it a sharp corner. */
type P = [x: number, y: number, corner?: 1];
type Pen = {
  /** The genre's colours: `a` for the outside, where it has to show on any page, `b` against it. */
  a: string;
  b: string;
  stage: 1 | 2 | 3;
  small: boolean;
};

const n1 = (v: number) => Math.round(v * 10) / 10;

/** A closed curve through the points, straight into corners. */
function curve(points: P[]) {
  const at = (i: number) => points[(i + points.length) % points.length]!;
  const pull = (i: number, sign: number): [number, number] => {
    const [x, y, corner] = at(i);
    if (corner) return [x, y];
    const [px, py] = at(i - 1);
    const [nx, ny] = at(i + 1);
    return [x + (sign * (nx - px)) / 6, y + (sign * (ny - py)) / 6];
  };
  let d = `M${at(0)[0]} ${at(0)[1]}`;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = pull(i, 1);
    const [bx, by] = pull(i + 1, -1);
    d += `C${n1(ax)} ${n1(ay)} ${n1(bx)} ${n1(by)} ${at(i + 1)[0]} ${at(i + 1)[1]}`;
  }
  return `${d}Z`;
}

/** The right half of an outline, from top to bottom, and its mirror image. */
const both = (half: P[]) => curve([...half, ...half.filter(([x]) => x !== 0).reverse().map(([x, y, c]): P => (c ? [-x, y, c] : [-x, y]))]);

const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
/** Black that meets the page: on a dark one it gets a thin rim, or it would vanish. */
const RIM = ' stroke="var(--rim)" stroke-width="4" stroke-linejoin="round" paint-order="stroke"';
const edge = (d: string) => `<path d="${d}" fill="${INK}"${RIM}/>`;
const line = (d: string, stroke: string, width: number) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}"/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${turn ? ` transform="rotate(${turn} ${x} ${y})"` : ""}/>`;
/** The same on the left. */
const pair = (s: string) => `${s}<g transform="scale(-1 1)">${s}</g>`;

/** A shape filled with smaller and smaller copies of itself, like the bands of a wing. */
function banded(d: string, [cx, cy]: [number, number], fills: string[], inner = 0.3) {
  const step = (1 - inner) / fills.length;
  return fills.map((f, i) => (i === 0 ? path(d, f) : `<path d="${d}" fill="${f}" transform="translate(${cx} ${cy}) scale(${n1((1 - i * step) * 100) / 100}) translate(${-cx} ${-cy})"/>`)).join("");
}

/** An eyespot: rings, a black heart and a glint. */
function spot(x: number, y: number, r: number, fills: string[], glint = true) {
  return fills.map((f, i) => dot(x, y, r * (1 - i / (fills.length + 0.4)), f)).join("") + (glint ? dot(x - r * 0.12, y - r * 0.14, Math.max(1.4, r * 0.11), LIGHT) : "");
}

/** Colours taking turns: more of them as the creature grows. */
const turns = (p: Pen, count: number, first: "a" | "b" = "a") => Array.from({ length: count }, (_, i) => ((i % 2 === 0) === (first === "a") ? p.a : p.b));
const bandsOf = (p: Pen) => (p.small ? 2 : p.stage * 2);

const CREATURES: Record<CreatureId, { genre: Genre; name: string; draw: (p: Pen) => string }> = {
  noir: {
    genre: "cri",
    name: "Cat",
    draw: (p) => {
      const head = both([[0, -40], [20, -43], [30, -53], [54, -88, 1], [64, -40], [70, -2], [58, 34], [32, 55], [0, 62]]);
      let s = banded(head, [0, 12], turns(p, bandsOf(p)), 0.34);
      s += pair(path(curve([[38, -50], [51, -72, 1], [55, -42]]), PIN));
      s += pair(oval(27, -2, 15, 13, INK) + oval(27, -2, 13, 11, LIGHT) + oval(27, -2, p.stage === 1 ? 6 : 3.6, 10.5, INK));
      s += path(both([[0, 20], [8, 20, 1], [0, 30, 1]]), PIN);
      if (!p.small) s += pair(line("M34 24L82 16M34 30L84 32", "var(--ink)", 1.8)) + line("M0 30V36C4 42 12 42 15 37M0 36C-4 42 -12 42 -15 37", p.b === INK ? p.a : INK, 2.2);
      if (p.stage >= 2) s += edge(both([[0, 58], [34, 50], [46, 58], [34, 70], [0, 78]])) + pair([14, 28].map((x) => dot(x, 65 - x / 7, 2.6, p.a)).join("")) + spot(0, 78, 10, [PIN, p.a, INK]);
      if (p.stage === 3) {
        s += edge(both([[0, -98], [16, -100], [30, -94], [34, -58, 1], [0, -52]])) + path(both([[0, -70], [32, -74, 1], [33, -61, 1], [0, -57]]), PIN) + edge(both([[0, -61], [36, -60], [55, -52], [36, -44], [0, -43]])) + oval(0, -54, 48, 3, p.a);
      }
      return s;
    },
  },
  constructivist: {
    genre: "cri",
    name: "Cobra",
    draw: (p) => {
      const coil = (y: number, w: number) => oval(0, y, w, 13, p.a) + oval(0, y, w - 5, 8.5, INK) + pair([0.25, 0.55, 0.82].map((k) => dot(w * k, y + 1, 3, p.a)).join(""));
      const hood = both([[0, -90], [18, -86], [28, -68], [46, -52], [64, -26], [64, 6], [44, 36], [26, 56], [24, 88, 1], [0, 90]]);
      let s = p.stage === 3 ? coil(86, 78) : "";
      if (p.stage >= 2) s += coil(p.stage === 3 ? 70 : 82, 58);
      s += banded(hood, [0, -16], turns(p, bandsOf(p)), 0.42);
      s += path(both([[0, -40], [13, -36], [17, 0], [15, 40], [17, 88, 1], [0, 90]]), INK);
      for (let y = -22; y < 84; y += p.small ? 22 : 11) s += line(`M-11 ${y}H11`, p.a, p.small ? 6 : 4);
      s += pair(spot(39, -14, 10 + p.stage * 2, [INK, p.a, PIN, INK].slice(0, 2 + p.stage).concat(p.stage === 1 ? [INK] : [])));
      s += line("M0 -48V-28M0 -28L-6 -18M0 -28L6 -18", PIN, 3.4);
      s += edge(both([[0, -92], [17, -88], [25, -70], [18, -50], [0, -44]])) + path(both([[0, -86], [12, -83], [17, -70], [12, -56], [0, -52]]), p.a);
      return s + pair(oval(10, -70, 6, 7.5, INK) + oval(10, -70, 1.6, 6, PIN));
    },
  },
  gothic: {
    genre: "hor",
    name: "Bat",
    draw: (p) => {
      const k = [0.78, 0.92, 1][p.stage - 1]!;
      const wing = curve([[6, -14], [26, -38], [44, -72, 1], [72, -62], [98, -22, 1], [90, 0], [86, 30, 1], [70, 16], [56, 42, 1], [40, 22], [22, 44, 1], [6, 26]]);
      let s = p.stage === 3 ? dot(0, -16, 82, PIN) + (p.small ? "" : dot(0, -16, 74, INK) + dot(0, -16, 71, PIN)) : "";
      let w = banded(wing, [12, -8], turns(p, bandsOf(p)), 0.24);
      if (p.stage >= 2 && !p.small) w += line("M44 -72L86 30M44 -72L56 42M44 -72L22 44", INK, 2.4) + dot(44, -72, 4, PIN);
      s += `<g transform="scale(${k})">${pair(w)}`;
      s += edge(both([[0, -36], [8, -38], [20, -66, 1], [25, -30], [22, -10], [18, 30], [0, 54]]));
      s += pair(path(curve([[13, -38], [19, -56, 1], [21, -34]]), PIN) + spot(10, -22, 7, [p.a, PIN, INK]));
      s += pair(path("M3 -8L10 -8L6.500 3Z", LIGHT));
      if (p.stage >= 2) s += [10, 21, 32].map((y, i) => line(`M${-11 + i * 2} ${y}Q0 ${y + 7} ${11 - i * 2} ${y}`, p.a, 3)).join("");
      return `${s}</g>`;
    },
  },
  nouveau: {
    genre: "fan",
    name: "Dragon",
    draw: (p) => {
      let s = "";
      if (p.stage === 3) {
        const wing = curve([[14, 20], [40, -34], [98, -84, 1], [92, -40], [99, -8, 1], [84, 4], [86, 36, 1], [66, 30], [58, 58, 1], [28, 48]]);
        s += pair(banded(wing, [26, 16], [p.a, p.b, p.a, p.b, INK], 0.3) + (p.small ? "" : line("M26 16L98 -84M26 16L99 -8M26 16L86 36", INK, 2)));
      }
      const tall = [0.74, 1, 1.08][p.stage - 1]!;
      const horn = curve([[14, -40], [24, -40 - 30 * tall], [48, -44 - 48 * tall, 1], [47, -40 - 20 * tall], [36, -30]]);
      s += pair(edge(horn) + (p.small ? "" : [0.3, 0.55, 0.78].map((k) => line(`M${17 + 18 * k} ${n1(-42 - 38 * tall * k)}L${32 + 14 * k} ${n1(-36 - 34 * tall * k)}`, p.b, 3)).join("")));
      if (p.stage >= 2) s += pair(banded(curve([[30, -26], [76, -44, 1], [62, -18], [82, -4, 1], [60, 6], [68, 30, 1], [28, 22]]), [32, 0], [p.a, p.b, INK], 0.4));
      const head = both([[0, -52], [20, -50], [40, -34], [44, -12], [32, 8], [24, 24], [29, 46], [20, 62], [0, 68]]);
      s += banded(head, [0, 0], turns(p, bandsOf(p)), 0.36);
      s += pair(path(curve([[9, -10], [22, -26], [40, -26, 1], [30, -8]]), INK) + oval(25, -17, 7.5, 6.5, PIN) + oval(25, -17, 2, 6, INK));
      s += pair(oval(11, 48, 5, 3.6, INK, 24));
      if (p.stage >= 2 && !p.small) s += [-42, -30, -4, 8, 20].map((y, i) => path(`M0 ${y - 5}L${6 - (i % 2)} ${y}L0 ${y + 5}L${-6 + (i % 2)} ${y}Z`, INK)).join("");
      if (p.stage === 3) s += path(both([[0, 60], [10, 66], [15, 80], [7, 84], [0, 99, 1]]), PIN) + path(both([[0, 66], [6, 74], [0, 86, 1]]), p.b);
      return s;
    },
  },
  retro: {
    genre: "sci",
    name: "Alien",
    draw: (p) => {
      let s = "";
      if (p.stage >= 2) s += pair(line("M16 -66C20 -84 30 -90 42 -88", p.a, 5) + spot(46, -86, 9, [PIN, p.b, INK]));
      s += banded(both([[0, -78], [36, -72], [62, -40], [59, -4], [38, 32], [16, 58], [0, 64]]), [0, -22], turns(p, bandsOf(p)), 0.4);
      s += pair(path(curve([[8, 10, 1], [14, -12], [38, -28], [52, -22, 1], [46, 0], [26, 14]]), INK) + oval(37, -14, 5, 3.4, LIGHT, -30) + (p.stage >= 2 ? line("M17 8C28 7 38 0 43 -8", p.b, 2.4) : ""));
      s += line("M-8 42Q0 46 8 42", INK, 3.4) + (p.small ? "" : pair(dot(3.5, 28, 1.7, INK)));
      if (p.stage === 3) {
        s += spot(0, -48, 13, [INK, p.b, PIN, INK]);
        s += oval(0, 74, 92, 19, p.a) + oval(0, 71, 84, 13, INK) + oval(0, 68, 58, 8, p.b) + pair([0, 26, 52, 76].map((x) => dot(x, 84 - (x * x) / 760, 3.6, x % 52 ? p.b : PIN)).join(""));
      }
      return s;
    },
  },
  rococo: {
    genre: "rom",
    name: "Aristocrat",
    draw: (p) => {
      const top = [-62, -78, -92][p.stage - 1]!;
      const wig = both([[0, top], [22, top + 3], [38, top + 20], [42, -40], [48, -10], [46, 20], [34, 36], [0, 40]]);
      let s = "";
      // The collar: a ruff that gains a layer.
      if (p.stage === 3) s += Array.from({ length: 13 }, (_, i) => spot(-72 + i * 12, 74 - Math.abs(i - 6) * 3.4, 12, [p.a, p.b, INK], false)).join("");
      s += Array.from({ length: 9 }, (_, i) => spot(-44 + i * 11, 58 - Math.abs(i - 4) * 2.5, 10, [INK, p.b, p.a], false)).join("");
      s += banded(wig, [0, -14], turns(p, bandsOf(p) + 1), 0.55);
      if (p.stage >= 2 && !p.small) s += pair([0, 1, 2].map((i) => line(`M4 ${top + 14 + i * 12}C16 ${top + 8 + i * 12} 28 ${top + 16 + i * 12} 32 ${top + 28 + i * 12}`, INK, 1.8)).join(""));
      s += path(both([[0, -34], [20, -28], [27, -6], [22, 22], [0, 40]]), LIGHT);
      for (let i = 0; i < p.stage; i++) s += pair(spot(48 - i * 1.5, 24 - i * 21, 13 - i, [p.a, p.b, p.a, INK].slice(p.small ? 1 : 0), false));
      s += pair(oval(11, -4, 4, 3.4, INK) + line("M5 -13Q11 -18 18 -13", INK, 2.4) + dot(16, 11, 4.4, p.b));
      s += path("M-7 21Q-3 17 0 19Q3 17 7 21Q0 28 -7 21Z", PIN) + line("M0 0V10", INK, 1.8);
      if (p.stage >= 2) s += dot(-15, 19, 2.1, INK);
      if (p.stage === 3) s += pair(path(curve([[4, -84], [14, -99], [34, -98], [40, -86, 1], [24, -84], [8, -76]]), PIN)) + spot(0, -82, 9, [INK, p.b, PIN]);
      return s;
    },
  },
  impressionist: {
    genre: "poe",
    name: "Peacock",
    draw: (p) => {
      // Feathers to the side are shorter, so the fan stays inside its frame.
      const feather = (angle: number, long: number, r: number, i: number) => {
        const reach = long * (1 - 0.26 * Math.abs(Math.sin((angle * Math.PI) / 180)));
        return `<g transform="rotate(${n1(angle)} 0 34)">${path(curve([[-3, 30], [-r, 34 - reach + r], [0, 34 - reach], [r, 34 - reach + r], [3, 30]]), i % 2 ? p.b : p.a)}${p.small ? "" : line(`M0 26V${n1(34 - reach + r * 2)}`, i % 2 ? p.a : p.b, 1.6)}${spot(0, 34 - reach + r * 1.15, r * 0.66, [INK, i % 2 ? p.a : p.b, PIN, INK].slice(0, p.small ? 2 : 4), false)}</g>`;
      };
      const fan = (count: number, spread: number, reach: number, r: number, from = 0) =>
        Array.from({ length: count }, (_, i) => i)
          .sort((x, y) => Math.abs(y - (count - 1) / 2) - Math.abs(x - (count - 1) / 2))
          .map((i) => feather(-spread + (i * 2 * spread) / (count - 1), reach, r, Math.abs(i - (count - 1) / 2) + from))
          .join("");
      let s = "";
      if (p.stage === 3) s += fan(13, 104, 130, 14, 1);
      if (p.stage >= 2) s += fan(9, 92, p.stage === 3 ? 102 : 122, 16);
      s += fan(5, p.stage === 1 ? 72 : 66, p.stage === 1 ? 112 : 76, p.stage === 1 ? 18 : 14, 1);
      s += edge(both([[0, -26], [9, -22], [10, -6], [22, 24], [24, 52], [12, 74], [0, 80]]));
      s += banded(both([[0, 4], [12, 24], [16, 50], [0, 70]]), [0, 42], [p.a, p.b, p.a, INK].slice(0, p.small ? 2 : p.stage + 1), 0.3);
      s += pair(dot(4.500, -14, 2.4, LIGHT)) + path("M-3.500 -9L3.500 -9L0 0Z", PIN);
      return s + [-1, 0, 1].map((i) => line(`M0 -24L${i * 8} -38`, "var(--ink)", 1.8) + dot(i * 8, -39, 3, PIN)).join("");
    },
  },
  ukiyoe: {
    genre: "lit",
    name: "Octopus",
    draw: (p) => {
      const arms = [
        "M14 2C22 30 18 58 6 70C-2 78 6 90 16 82",
        "M26 0C44 26 46 52 34 66C26 78 40 90 52 78C58 70 50 64 46 68",
        "M36 -6C64 8 74 34 64 50C56 64 72 74 82 62C88 52 78 46 74 52",
        "M40 -16C70 -20 90 -6 90 14C90 30 74 30 74 18C74 10 82 10 83 15",
      ];
      const count = p.stage + 1;
      const mine = p.stage === 1 ? [arms[0]!, arms[1]!] : arms.slice(0, count);
      const suckers: [number, number][] = [[19, 34], [16, 56], [41, 34], [38, 58], [67, 26], [66, 46], [68, -14], [84, 0]];
      let s = pair(mine.map((d) => line(d, p.a, 13) + line(d, p.b, 6)).reverse().join(""));
      if (p.stage >= 2 && !p.small) s += pair(suckers.slice(0, count * 2).map(([x, y]) => dot(x, y, 2.3, INK)).join(""));
      s += banded(both([[0, -88], [32, -82], [52, -54], [46, -22], [40, 2], [22, 14], [0, 16]]), [0, -40], turns(p, bandsOf(p)), 0.36);
      s += pair(spot(20, -14, 12, [INK, p.b, PIN, INK].slice(0, p.stage === 1 ? 2 : 4).concat(p.stage === 1 ? [INK] : [])));
      if (p.stage === 3) s += pair([[14, -72, 4], [30, -60, 5], [36, -42, 3.4]].map(([x, y, r]) => spot(x!, y!, r!, [INK, p.b], false)).join("")) + spot(0, -60, 8, [INK, p.b, INK]);
      return s + line("M-6 4Q0 8 6 4", INK, 3);
    },
  },
  poster: {
    genre: "non",
    name: "Tortoise",
    draw: (p) => {
      let s = pair(banded(curve([[34, -34], [58, -60], [80, -58], [78, -38], [52, -16]]), [58, -42], [p.a, p.b, p.a].slice(0, p.stage), 0.4) + banded(curve([[36, 46], [60, 58], [74, 80], [56, 82], [28, 64]]), [54, 66], [p.a, p.b, p.a].slice(0, p.stage), 0.4));
      s += path(both([[0, 70], [6, 74], [0, 94, 1]]), p.a);
      s += path(both([[0, -92], [14, -88], [19, -72], [14, -48], [0, -44]]), p.a) + pair(dot(9, -78, 3.4, INK)) + (p.stage >= 2 ? path(both([[0, -88], [5, -82], [0, -62]]), p.b) : "");
      const shell = both([[0, -58], [32, -50], [56, -16], [58, 22], [38, 60], [0, 72]]);
      s += edge(shell) + `<g transform="translate(0 .7) scale(.9)">${banded(shell, [0, 6], turns(p, bandsOf(p) + 1), 0.3)}</g>`;
      if (p.stage >= 2) {
        const hex: [number, number][] = [[0, -26], [22, -12], [22, 20], [0, 36], [-22, 20], [-22, -12]];
        s += line(`M${hex.map((h) => h.join(" ")).join("L")}Z`, INK, 3) + line(hex.map(([x, y]) => `M${x} ${y}L${n1(x * 2.25)} ${n1((y - 6) * 1.75 + 6)}`).join(""), INK, 3);
      }
      if (p.stage === 3) {
        // It has found its way: a compass on its back.
        s += dot(0, 5, 21, INK) + dot(0, 5, 18, LIGHT) + [45, 0].map((a) => [0, 90, 180, 270].map((q) => path(`M0 ${a ? -9 : -17}L4 -3L0 0L-4 -3Z`, a ? p.a : q === 0 ? PIN : INK).replace("/>", ` transform="translate(0 5) rotate(${a + q})"/>`)).join("")).join("");
        if (!p.small) s += Array.from({ length: 20 }, (_, i) => dot(51 * Math.sin((i * Math.PI) / 10), 6 - 58 * Math.cos((i * Math.PI) / 10), 2, p.b)).join("");
      } else s += spot(0, 6, p.stage === 1 ? 14 : 11, [INK, p.b, PIN]);
      return s;
    },
  },
  nordic: {
    genre: "lit",
    name: "Stag",
    draw: (p) => {
      const antler = ["M14 -28C18 -46 30 -54 32 -72M23 -46L38 -52", "M14 -28C18 -48 44 -52 46 -90M28 -47L20 -70M42 -62L62 -74", "M14 -28C18 -50 52 -46 60 -94M28 -45L18 -74M44 -52L40 -88M53 -64L78 -78M36 -47L64 -46"][p.stage - 1]!;
      let s = pair(line(antler, p.a, 9) + (p.small ? "" : line(antler, p.b, 3)));
      if (p.stage >= 2) s += banded(both([[0, 20], [34, 26], [50, 50], [40, 78, 1], [26, 74], [20, 90, 1], [8, 84], [0, 98, 1]]), [0, 40], turns(p, p.stage * 2, "b"), 0.4);
      s += pair(banded(curve([[20, -24], [40, -40], [66, -40, 1], [54, -18], [26, -6]]), [36, -24], [p.a, PIN], 0.42));
      s += banded(both([[0, -36], [18, -34], [31, -18], [27, 8], [18, 34], [19, 54], [0, 64]]), [0, 4], turns(p, bandsOf(p)), 0.36);
      s += pair(spot(18, -6, 7.5, [INK, p.b, INK]));
      s += path(both([[0, 42], [12, 44], [11, 54], [0, 60]]), p.stage === 3 ? PIN : INK);
      if (p.stage === 3 && !p.small) s += pair([[86, -40], [92, 8], [72, 34], [88, 66]].map(([x, y]) => line(`M${x! - 5} ${y}H${x! + 5}M${x} ${y! - 5}V${y! + 5}M${x! - 3.5} ${y! - 3.5}L${x! + 3.5} ${y! + 3.5}M${x! + 3.5} ${y! - 3.5}L${x! - 3.5} ${y! + 3.5}`, p.a, 1.8)).join("")) + path("M0 -30L5 -20L0 -10L-5 -20Z", INK);
      return s;
    },
  },
  bauhaus: {
    genre: "non",
    name: "Owl",
    draw: (p) => {
      let s = "";
      if (p.stage === 3) s += [[70, 88, p.a], [58, 77, PIN]].map(([w, y, f]) => `<rect x="${-(w as number)}" y="${y}" width="${2 * (w as number)}" height="11" fill="${f}"/><rect x="${-(w as number) + 6}" y="${(y as number) + 3}" width="${2 * (w as number) - 6}" height="5" fill="${LIGHT}"/>`).join("");
      const lift = p.stage === 3 ? -8 : 0;
      s += `<g transform="translate(0 ${lift})">`;
      s += banded(both([[0, -66], [22, -70], [48, -92, 1], [56, -52], [60, -4], [50, 46], [26, 76], [0, 84]]), [0, 8], p.stage === 1 ? [p.a, p.b] : [p.a, p.b, p.a], 0.62);
      if (p.stage >= 2) s += pair(banded(curve([[46, -30], [68, 6], [66, 44], [46, 72, 1], [38, 20]]), [52, 20], turns(p, p.stage + 1), 0.3).replace(/^<path/, `<path stroke="${INK}" stroke-width="2.5"`));
      const rows = p.small ? 2 : p.stage + 1;
      for (let r = 0; r < rows; r++) {
        const count = 5 - (r % 2);
        for (let i = 0; i < count; i++) s += path(`M${n1((i - count / 2) * 15)} ${12 + r * 13}a7.5 11 0 0 0 15 0Z`, (r + i) % 2 ? p.b : INK);
      }
      s += pair(spot(23, -30, 25, [INK, p.b, p.a, p.b, PIN, INK].slice(0, p.small ? 2 : 2 + p.stage).concat(p.small || p.stage < 3 ? [INK] : [])));
      s += path(both([[0, -26], [8, -20], [0, 4, 1]]), PIN);
      s += pair(line("M10 82V88M18 80V86M26 77V83", "var(--ink)", 4));
      return `${s}</g>`;
    },
  },
  popart: {
    genre: "com",
    name: "Masked hero",
    draw: (p) => {
      let s = "";
      if (p.stage === 3) {
        const burst = (r: number, q: number) => `M${Array.from({ length: 32 }, (_, i) => `${n1((i % 2 ? q : r) * Math.sin((i * Math.PI) / 16))} ${n1(-(i % 2 ? q : r) * Math.cos((i * Math.PI) / 16))}`).join("L")}Z`;
        s += path(burst(99, 74), PIN) + path(burst(88, 65), p.b);
        if (!p.small) for (let y = -60; y <= 60; y += 12) for (let x = -60; x <= 60; x += 12) if (Math.hypot(x, y) < 66) s += dot(x + (y % 24 ? 6 : 0), y, 2.2, p.a);
      }
      if (p.stage >= 2) {
        s += pair(banded(curve([[10, 24], [40, 30], [62, 54], [78, 92, 1], [44, 82], [16, 90, 1]]), [28, 48], [PIN, INK, PIN], 0.5));
        s += path(both([[0, 34], [22, 36], [42, 50], [40, 90, 1], [0, 92]]), p.a) + path(both([[0, 54], [18, 54, 1], [16, 68], [0, 84, 1]]), INK) + path(both([[0, 58], [13, 58, 1], [11, 67], [0, 77, 1]]), p.b);
      }
      const head = both([[0, -66], [28, -62], [45, -34], [43, 0], [28, 30], [0, 42]]);
      s += edge(head) + `<g transform="translate(0 -1) scale(.92)">${path(head, LIGHT)}</g>`;
      s += banded(both([[0, -62], [26, -58], [42, -34], [41, -2, 1], [22, 2], [8, -4], [0, 4, 1]]), [0, -30], turns(p, p.small ? 1 : p.stage * 2 - 1), 0.5);
      s += pair(path(curve([[6, -14, 1], [18, -28], [36, -30, 1], [30, -13], [16, -9]]), INK) + path(curve([[11, -15, 1], [19, -24], [31, -26, 1], [26, -15], [17, -12]]), LIGHT));
      s += line("M-12 20Q2 28 13 17", INK, 3.6) + (p.small ? "" : line("M-4 33H4", INK, 2.4));
      if (p.stage >= 2) s += pair(path("M34 -50L54 -80L46 -38Z", p.a)) + spot(0, -44, 8, [INK, p.b, PIN]);
      return s;
    },
  },
  deco: {
    genre: "cla",
    name: "Scarab",
    draw: (p) => {
      let s = "";
      if (p.stage === 3) {
        // Wings in rows of feathers, as on a cinema front.
        const wing = curve([[12, -6], [40, -46], [98, -62, 1], [97, -26], [78, 8], [44, 28], [14, 30]]);
        s += pair(banded(wing, [14, 4], [p.a, p.b, INK, p.a, p.b, INK, p.a], 0.2) + (p.small ? "" : line([-34, -26, -17, -7, 4, 16].map((a) => `M14 4L${n1(14 + 100 * Math.cos((a * Math.PI) / 180) * 0.62)} ${n1(4 + 100 * Math.sin((a * Math.PI) / 180) * 0.62)}`).join(""), INK, 1.8)));
      }
      s += pair(line("M20 -30L42 -46L38 -66M28 34L52 46L56 70", "var(--ink)", 5) + (p.stage < 3 ? line("M30 4L56 2L68 16", "var(--ink)", 5) : ""));
      if (p.stage >= 2) s += spot(0, -80, 18, [PIN, p.b, PIN, p.b].slice(0, p.stage + 1), false) + pair(line("M38 -66Q30 -80 20 -80", "var(--ink)", 5));
      s += edge(both([[0, -56], [16, -56], [24, -42], [18, -30], [0, -28]])) + pair(dot(12, -46, 3.4, p.b));
      s += banded(both([[0, -36], [26, -34], [34, -20], [30, -8], [0, -4]]), [0, -20], [p.a, p.b, p.a].slice(0, p.stage), 0.4);
      const shell = curve([[1.5, -4, 1], [28, -4], [39, 22], [32, 56], [1.5, 80, 1]]);
      s += edge(both([[0, -8], [32, -8], [43, 22], [35, 60], [0, 86]])) + pair(banded(shell, [6, 30], turns(p, bandsOf(p)), 0.3));
      if (p.stage >= 2) s += pair(spot(19, 24, 8, [INK, p.b, PIN, INK].slice(0, p.stage + 1), false));
      return s;
    },
  },
  neoclassical: {
    genre: "cla",
    name: "Knight",
    draw: (p) => {
      let s = "";
      // Ostrich plumes: one, then a whole fan of them.
      const plume = (turn: number, tall: number, fills: string[]) => `<g transform="rotate(${turn} 0 -40)">${banded(both([[0, -40 - tall], [12, -34 - tall], [18, -18 - tall], [10, -58], [0, -44]]), [0, -30 - tall * 0.8], fills, 0.3)}${p.small ? "" : line(`M0 -50V${-34 - tall}`, INK, 1.6)}</g>`;
      if (p.stage === 3) s += pair(plume(66, 72, [p.a, INK, p.b]) + plume(44, 66, [PIN, p.b, PIN]) + plume(22, 60, [p.a, INK, p.b]));
      if (p.stage >= 2) s += plume(0, 57, [PIN, p.b, PIN]);
      if (p.stage >= 2) s += banded(both([[0, 44], [34, 46], [66, 62], [74, 90, 1], [36, 86], [0, 96]]), [0, 66], turns(p, p.stage + 1), 0.4) + pair(dot(52, 72, 3.6, INK));
      const helm = both([[0, -62], [26, -57], [44, -34], [47, 0], [40, 36], [22, 58], [0, 72]]);
      s += banded(helm, [0, 0], turns(p, bandsOf(p)), 0.5);
      s += path(both([[0, -20], [40, -26, 1], [44, -10], [38, 0, 1], [0, -2]]), INK);
      s += pair(p.stage === 1 ? oval(20, -12, 5, 3.4, LIGHT) : spot(20, -12, 6, [p.b, PIN, INK], false));
      s += path(both([[0, -64], [4.500, -60], [6, 0], [4, 60], [0, 70]]), p.b === INK ? p.a : p.b) + line("M0 -58V66", INK, 1.8);
      s += pair([14, 24, 34].slice(0, p.small ? 1 : 3).flatMap((y) => [14, 22, 30].map((x) => (x + (y - 14) * 0.4 < 34 ? dot(x, y, 2.6, INK) : ""))).join(""));
      if (p.stage === 3) s += path(both([[0, -52], [30, -46], [42, -36, 1], [44, -26, 1], [28, -34], [0, -39]]), INK) + spot(0, -45, 8, [PIN, p.b, PIN]) + pair(dot(18, -42, 3, PIN) + dot(32, -36, 3, PIN));
      return s;
    },
  },
};

export const creatureName = (id: string) => CREATURES[id as CreatureId]?.name ?? null;

/** The creature as SVG markup in a box from -104 to 104. `locked` shows only its shape, waiting to be coloured in. */
export function drawCreature(id: string, stage: number, opts: { small?: boolean; locked?: boolean } = {}): string {
  const { genre, draw } = CREATURES[id as CreatureId] ?? CREATURES.impressionist;
  const g = GENRES[genre];
  // Crime's deep colour is close to black: outermost it would vanish on a dark page.
  const [a, b] = genre === "cri" ? [g.pale, INK] : [g.deep, g.pale];
  const level = Math.max(1, Math.min(3, stage)) as 1 | 2 | 3;
  if (opts.locked) return `<g transform="scale(.95)">${draw({ a, b, stage: 2, small: true }).replace(/(fill|stroke)="(?!none)[^"]*"/g, '$1="var(--blank-tone)"')}</g>`;
  const body = draw({ a, b, stage: level, small: opts.small ?? false });
  return `<g transform="scale(${[0.86, 0.95, 1][level - 1]})">${body}</g>`;
}
