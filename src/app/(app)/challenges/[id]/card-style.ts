/** How a bingo card is laid out, shared by the card in play and the one being made. Keyed by squares per row. */

/** Smaller cards stay compact instead of blowing three squares up to full width. */
export const CARD_WIDTH: Record<number, string> = { 3: "max-w-md", 4: "max-w-xl", 5: "max-w-2xl" };

const square = "relative flex w-full flex-col items-center justify-center overflow-hidden p-1 text-center";
/** On a phone the squares of a big card are taller than wide, so their words fit at a readable size. */
export const SQUARE: Record<number, string> = {
  3: `${square} aspect-square`,
  4: `${square} aspect-[4/5] sm:aspect-square`,
  5: `${square} aspect-[2/3] sm:aspect-square`,
};

export const SQUARE_TEXT: Record<number, string> = {
  3: "text-[15px] leading-tight",
  4: "text-[13px] leading-tight hyphens-auto [hyphenate-limit-chars:9_4_4] sm:text-[15px]",
  5: "text-xs leading-[1.15] tracking-tight hyphens-auto [hyphenate-limit-chars:9_4_4] [overflow-wrap:anywhere] sm:text-[15px] sm:leading-tight sm:tracking-normal",
};
