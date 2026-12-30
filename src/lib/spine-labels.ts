import type { BoundingBox } from "@/db/schema";

type Marked = { id: string; box: BoundingBox | null; first: boolean };

const LABEL = { w: 27, h: 23 };
const ROWS = 5;

/**
 * Where each spine's number goes on a photo shown `width` pixels wide, so that numbers never cover each other: each
 * is pushed down its spine until it's clear of the rest. Numbers to check get their place first; one that finds no
 * room is left out (null), and its book is in the list next to the photo anyway.
 */
export function labelRows(spines: Marked[], width: number): Map<string, number | null> {
  const height = width * 0.75;
  const placed: { x: number; y: number }[] = [];
  const out = new Map<string, number | null>();
  for (const s of [...spines].sort((a, b) => Number(b.first) - Number(a.first))) {
    if (!s.box) continue;
    const x = (s.box.x + s.box.w / 2) * width;
    let row: number | null = null;
    for (let i = 0; i < ROWS && row === null; i++) {
      const y = s.box.y * height + i * LABEL.h;
      if (placed.every((p) => Math.abs(p.x - x) >= LABEL.w || Math.abs(p.y - y) >= LABEL.h)) {
        placed.push({ x, y });
        row = i;
      }
    }
    out.set(s.id, row === null ? null : row * LABEL.h);
  }
  return out;
}
