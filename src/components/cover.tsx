"use client";

import { useEffect, useRef, useState } from "react";
import { GENRES, type Fill, type Genre } from "@/lib/genre";
import { drawCover, hashSeed } from "@/lib/moth";
import { FILLED } from "./binding";

type Props = {
  seed: string;
  title: string;
  authors: string[];
  url: string | null;
  className?: string;
  /** Small covers show the pattern alone; the title stands next to them. */
  size?: "sm" | "md" | "lg";
  genre?: Genre;
  /** How much of a drawn cover is coloured in. Left out where the reader's own reading isn't known. */
  fill?: Fill;
};

/** The real cover when we have one; otherwise a drawn one: wing bands in the genre's colours, with the title on a label. */
export function Cover({ seed, title, authors, url, className = "", size = "md", genre = "lit", fill = "blank" }: Props) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A server-rendered image can fail before hydration attaches onError; check once mounted.
  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth < 20) setFailed(true);
  }, [url]);
  const showImage = url && !failed;
  return (
    <div className={`relative aspect-[2/3] overflow-hidden bg-lining ${className}`} style={{ containerType: "inline-size" }}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- covers come from many hosts; next/image would need every one allow-listed
        <img
          ref={img}
          src={url}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
          // Open Library answers a missing cover with a 1×1 placeholder rather than an error.
          onLoad={(e) => e.currentTarget.naturalWidth < 20 && setFailed(true)}
        />
      ) : (
        <Drawn seed={seed} title={title} author={authors[0] ?? ""} genre={genre} filled={FILLED[fill]} label={size !== "sm"} />
      )}
    </div>
  );
}

function Drawn({ seed, title, author, genre, filled, label }: { seed: string; title: string; author: string; genre: Genre; filled: number; label: boolean }) {
  const g = GENRES[genre];
  const pattern = (colours: [string, string], cut: number) => (
    <svg
      viewBox="0 0 100 150"
      preserveAspectRatio="none"
      aria-hidden
      className="absolute inset-0 h-full w-full"
      style={cut ? { clipPath: `inset(${cut}% 0 0 0)` } : undefined}
      dangerouslySetInnerHTML={{ __html: drawCover(hashSeed(seed), genre, colours) }}
    />
  );
  const longest = Math.max(...title.split(/\s/).map((w) => w.length), 1);
  const narrow = longest > 9;
  return (
    <>
      {filled < 100 && pattern(["#b3c2bb", "#ffffff"], 0)}
      {filled > 0 ? pattern([g.deep, g.pale], 100 - filled) : <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3.5%]" style={{ background: g.deep }} />}
      {label && (
        <span className="absolute inset-x-[7%] top-[6%] bg-white p-[6cqw] text-[#0a0c0b] shadow-[0_0_0_1.5px_#0a0c0b]">
          <span className="line-clamp-4 font-display leading-none font-extrabold break-words hyphens-auto" style={{ fontSize: `${Math.min(16, (narrow ? 172 : 118) / longest).toFixed(1)}cqw`, fontStretch: narrow ? "50%" : "75%" }}>
            {title}
          </span>
          <span className="mt-[4cqw] line-clamp-2 text-[max(10px,7.5cqw)] leading-tight">{author}</span>
        </span>
      )}
    </>
  );
}
