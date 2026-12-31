"use client";

import { useState } from "react";
import { coverChoicesAction, setCoverAction } from "@/app/actions/books";
import { Button, ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** For a cover that belongs to another book: pick one of the others the catalogues have. */
export function WrongCover({ workId, editionId, title }: { workId: string; editionId: string; title: string }) {
  const { pending, error, go } = useAction();
  const [choices, setChoices] = useState<string[] | null>(null);
  const [broken, setBroken] = useState<string[]>([]);
  const shown = choices?.filter((url) => !broken.includes(url));
  const drop = (url: string) => setBroken((b) => [...b, url]);
  const find = () =>
    go(async () => {
      const res = await coverChoicesAction(workId, editionId);
      if (res.ok) setChoices(res.data);
      return res;
    });
  return (
    <div className="flex w-full flex-col gap-2">
      {shown ? (
        <>
          <p role="status">{shown.length ? "Pick the right cover. It changes for everyone who has this book." : "The catalogues have no other cover for this book."}</p>
          {shown.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-3">
              {shown.map((url, i) => (
                <li key={url}>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Use cover ${i + 1} for ${title}`}
                    className="block aspect-[2/3] w-full overflow-hidden border-2 border-transparent bg-sunk hover:border-ink disabled:opacity-60"
                    onClick={() => go(() => setCoverAction(workId, editionId, url), () => setChoices(null))}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- same hosts as Cover */}
                    <img src={url} alt="" className="h-full w-full object-cover" onError={() => drop(url)} onLoad={(e) => e.currentTarget.naturalWidth < 20 && drop(url)} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="quiet" className="self-start" disabled={pending} onClick={() => setChoices(null)}>
            {shown.length ? "Keep this one" : "Close"}
          </Button>
        </>
      ) : (
        <Button size="sm" variant="quiet" className="self-start" disabled={pending} onClick={find}>
          {pending ? "Looking for covers…" : "Wrong cover?"}
        </Button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
