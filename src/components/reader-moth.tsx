import { useId } from "react";
import { drawMoth, type MothSpec } from "@/lib/moth";

/** Below this width the fine lines smear, so the simpler drawing is used. */
const SMALL = 72;

/**
 * A reader's moth, wherever the reader appears. Give it a `size` for avatars; without one it fills
 * its container.
 */
export function ReaderMoth({ moth, size, title, className = "" }: { moth: MothSpec; size?: number; title?: string; className?: string }) {
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { viewBox, body } = drawMoth(moth, id, size && size < SMALL ? "small" : "full");
  return (
    <svg
      viewBox={viewBox}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      width={size}
      height={size}
      className={`shrink-0 ${size ? "" : "h-auto w-full"} ${className}`}
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}
