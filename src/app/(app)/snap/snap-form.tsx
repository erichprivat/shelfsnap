"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPlaceAction } from "@/app/actions/places";
import { readSnapAction } from "@/app/actions/snap";
import { Button, ErrorText, Input, Select } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { shrinkForUpload, uploadWithProgress } from "@/lib/shrink-image";
import type { ReadOutcome } from "@/server/snaps";

const MAX_BYTES = 20 * 1024 * 1024;
const NEW_SHELF = "__new";
const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
/** Two shelves are read at once: quicker than one by one, without piling up model calls. */
const PARALLEL_READS = 2;

type Phase = "ready" | "preparing" | "uploading" | "reading" | "done" | "failed";
type Item = {
  key: string;
  file: File;
  preview: string;
  locationId: string;
  phase: Phase;
  progress: number;
  startedAt: number | null;
  sessionId: string | null;
  outcome: ReadOutcome | null;
  error: string | null;
};

/** Kept outside the component: reading the clock is a side effect, never part of rendering. */
const clock = () => Date.now();

const isImage = (f: File) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name);
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/**
 * Shelf photos in, one snap per photo. Photos show up the moment they're dropped or picked; each then
 * says what it's doing (shrinking, uploading with progress, reading with a timer) until it's ready to review.
 */
export function SnapForm({ places: saved, defaultPlace, remaining }: { places: { id: string; label: string }[]; defaultPlace: string; remaining: number | null }) {
  const router = useRouter();
  // Shelves made here show up straight away, before the page refreshes with them.
  const [made, setMade] = useState<{ id: string; label: string }[]>([]);
  const places = [...saved, ...made.filter((m) => !saved.some((p) => p.id === m.id))];
  const [creating, setCreating] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [shelf, setShelf] = useState(defaultPlace);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState(0);
  // The queue as of the last render, for the async workers to read.
  const latest = useRef(items);
  useEffect(() => {
    latest.current = items;
  }, [items]);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  // Free the thumbnails when leaving the page.
  useEffect(() => () => latest.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);
  // A timer for "Reading spines… 14s" while anything is being read.
  const reading = items.some((i) => i.phase === "reading");
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(t);
  }, [reading]);
  // A photo dropped beside the box shouldn't open in the tab and lose the page.
  useEffect(() => {
    const stop = (e: DragEvent) => e.dataTransfer?.types.includes("Files") && e.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  const update = (key: string, patch: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    const fresh = [...files].filter(isImage).map<Item>((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
      locationId: shelf,
      phase: file.size > MAX_BYTES ? "failed" : "ready",
      progress: 0,
      startedAt: null,
      sessionId: null,
      outcome: null,
      error: file.size > MAX_BYTES ? "Too large: 20 MB at most" : null,
    }));
    setItems((list) => [...list, ...fresh]);
  };

  const remove = (key: string) =>
    setItems((list) => {
      const gone = list.find((i) => i.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return list.filter((i) => i.key !== key);
    });

  /**
   * Shrink, upload, read: one photo from start to finish. `stop` means the reader is out of snaps;
   * `doneId` is the snap to review when it worked.
   */
  const process = async (item: Item): Promise<{ stop: boolean; doneId: string | null }> => {
    let sessionId = item.sessionId;
    if (!sessionId) {
      update(item.key, { phase: "preparing", error: null, startedAt: null });
      const blob = await shrinkForUpload(item.file);
      const form = new FormData();
      form.append("photo", blob instanceof File ? blob : new File([blob], item.file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
      if (item.locationId) form.append("locationId", item.locationId);
      update(item.key, { phase: "uploading", progress: 0 });
      const res = await uploadWithProgress("/api/snaps", form, (p) => update(item.key, { progress: p }));
      if (!res.ok) {
        update(item.key, { phase: "failed", error: res.error });
        return { stop: res.status === 429, doneId: null };
      }
      sessionId = res.id;
    }
    const startedAt = clock();
    setNow(startedAt);
    update(item.key, { phase: "reading", sessionId, startedAt });
    const read = await readSnapAction(sessionId);
    if (!read.ok) update(item.key, { phase: "failed", error: read.error });
    else if (read.data.status === "failed") update(item.key, { phase: "failed", outcome: read.data, error: read.data.error });
    else {
      update(item.key, { phase: "done", outcome: read.data });
      return { stop: false, doneId: sessionId };
    }
    return { stop: false, doneId: null };
  };

  const start = async (only?: Item[]) => {
    const queue = only ?? latest.current.filter((i) => i.phase === "ready").slice(0, remaining ?? undefined);
    if (queue.length === 0) return;
    setRunning(true);
    const total = latest.current.length;
    let stop = false;
    const doneIds: string[] = [];
    const worker = async () => {
      while (!stop && queue.length) {
        const result = await process(queue.shift()!);
        if (result.doneId) doneIds.push(result.doneId);
        if (result.stop) stop = true;
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL_READS, queue.length) }, worker));
    setRunning(false);
    // A single photo goes straight to its review, as before.
    if (!only && total === 1 && doneIds.length === 1) router.push(`/snap/${doneIds[0]}`);
  };

  const ready = items.filter((i) => i.phase === "ready");
  const done = items.filter((i) => i.phase === "done");
  const willRead = remaining === null ? ready.length : Math.min(ready.length, remaining);
  const spinesFound = done.reduce((n, i) => n + (i.outcome?.spines ?? 0), 0);

  return (
    <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <div
          onDragEnter={(e) => {
            if (e.dataTransfer.types.includes("Files")) setDragging(true);
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            add(e.dataTransfer.files);
          }}
          className={`relative flex flex-col items-center justify-center gap-4 rounded-[3px] border border-dashed p-6 text-center transition-colors ${
            items.length ? "min-h-40" : "aspect-[4/3]"
          } ${dragging ? "border-accent bg-accent/[0.07]" : "border-rule-strong bg-paper-raised"}`}
        >
          <svg viewBox="0 0 48 48" className={`h-12 w-12 transition-transform ${dragging ? "scale-110 text-accent" : "text-ink-3"}`} fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
            <path d="M6 15h7l3-4h16l3 4h7v24H6z" strokeLinejoin="round" />
            <circle cx="24" cy="26" r="7.5" />
          </svg>
          <p className="font-serif text-xl">{dragging ? "Drop to add these photos" : items.length ? "Add more shelves" : "Photos of your shelves"}</p>
          <p className="max-w-sm text-sm text-ink-3">
            <span className="[@media(pointer:coarse)]:hidden">Drop them here, or choose several at once. </span>One shelf per photo. JPEG, PNG or HEIC, up to 20 MB.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {/* On phones the camera opens straight away; the other button picks from the photo library. */}
            <span className="hidden [@media(pointer:coarse)]:contents">
              <Button type="button" variant="accent" onClick={() => camera.current?.click()}>
                {items.length ? "Take another photo" : "Take a photo"}
              </Button>
            </span>
            <Button type="button" variant="line" onClick={() => library.current?.click()}>
              Choose photos
            </Button>
          </div>
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={library}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose shelf photos"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {items.length > 0 && (
          <ol className="flex flex-col border-t border-rule" aria-label="Shelf photos" aria-live="polite">
            {items.map((item, i) => (
              <Row
                key={item.key}
                n={i + 1}
                item={item}
                now={now}
                places={places}
                locked={running || item.phase !== "ready"}
                waiting={running && item.phase === "ready"}
                onShelf={(locationId) => update(item.key, { locationId })}
                onRemove={() => remove(item.key)}
                onRetry={() => start([item])}
              />
            ))}
          </ol>
        )}
      </div>

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <span className="label" id="snap-shelf">
            Which shelf is this?
          </span>
          <Select
            aria-labelledby="snap-shelf"
            value={creating ? NEW_SHELF : shelf}
            onChange={(e) => {
              if (e.target.value === NEW_SHELF) return setCreating(true);
              setCreating(false);
              setShelf(e.target.value);
            }}
          >
            <option value="">Decide later</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value={NEW_SHELF}>New shelf…</option>
          </Select>
          {creating && (
            <NewShelf
              rooms={places}
              onCancel={() => setCreating(false)}
              onMade={(place) => {
                setMade((m) => [...m, place]);
                setShelf(place.id);
                setCreating(false);
                // Photos already added that had no shelf yet go on the new one too.
                setItems((list) => list.map((i) => (i.phase === "ready" && !i.locationId ? { ...i, locationId: place.id } : i)));
                router.refresh();
              }}
            />
          )}
          <span className="text-xs text-ink-3">
            {places.length === 0 ? (
              <>
                Pick <span className="text-ink-2">New shelf…</span> to place books as you go, or{" "}
                <Link href="/places" className="underline underline-offset-4">
                  set up all your rooms
                </Link>
                .
              </>
            ) : items.length ? (
              "For photos you add next. Each photo can have its own shelf."
            ) : (
              "Books are added in the order they stand, after anything already there."
            )}
          </span>
        </div>
        <ol className="flex flex-col gap-2 border-t border-rule pt-5 text-sm text-ink-2">
          {["Hold the phone level, square to the shelf.", "Get close enough that spine text is readable.", "Avoid glare from lamps and windows."].map((t, i) => (
            <li key={t} className="flex gap-3">
              <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        {remaining !== null && ready.length > remaining && (
          <p className="border-l-2 border-ochre pl-3 text-sm text-ink-2">
            {remaining === 0 ? "You have no snaps left this month." : `You have ${plural(remaining, "snap")} left this month, so the first ${remaining} ${remaining === 1 ? "photo is" : "photos are"} read. The rest stay here.`}
          </p>
        )}
        <Button variant="accent" size="lg" disabled={running || willRead === 0} onClick={() => start()}>
          {running ? "Reading shelves…" : willRead > 1 ? `Read ${willRead} shelves` : "Read this shelf"}
        </Button>
        {done.length > 0 && !running && (
          <div className="flex flex-col gap-2 border-t border-rule pt-4">
            <p className="text-[15px]">
              {plural(done.length, "shelf", "shelves")} read · {plural(spinesFound, "spine")} found
            </p>
            <Button variant="line" onClick={() => router.push(`/snap/${done[0]!.sessionId}`)}>
              Review {done.length > 1 ? "the first shelf" : "it"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Names a shelf without leaving the snap page; it can sit inside an existing room. */
function NewShelf({ rooms, onMade, onCancel }: { rooms: { id: string; label: string }[]; onMade: (place: { id: string; label: string }) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const { pending, error, go } = useAction();
  const save = () =>
    go(async () => {
      const res = await createPlaceAction(name, parent || null);
      if (res.ok) {
        const room = rooms.find((r) => r.id === parent);
        onMade({ id: res.data, label: room ? `${room.label} / ${name.trim()}` : name.trim() });
      }
      return res;
    });
  return (
    <div className="flex flex-col gap-2 rounded-[3px] border border-rule bg-paper-raised p-3">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (name.trim() && !pending) save();
          }
        }}
        placeholder="Name it, e.g. Hallway, top shelf"
        aria-label="New shelf name"
        maxLength={60}
        autoFocus
        className="h-9 text-sm"
      />
      {rooms.length > 0 && (
        <Select value={parent} onChange={(e) => setParent(e.target.value)} aria-label="Inside" className="h-9 text-sm">
          <option value="">On its own</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              Inside {r.label}
            </option>
          ))}
        </Select>
      )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" disabled={pending || !name.trim()} onClick={save}>
          Add shelf
        </Button>
        <Button type="button" size="sm" variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

const STATUS: Record<Phase, string> = {
  ready: "Ready",
  preparing: "Getting it ready…",
  uploading: "Uploading",
  reading: "Reading spines",
  done: "Done",
  failed: "Didn't work",
};

function Row({
  n,
  item,
  now,
  places,
  locked,
  waiting,
  onShelf,
  onRemove,
  onRetry,
}: {
  n: number;
  item: Item;
  now: number;
  places: { id: string; label: string }[];
  locked: boolean;
  waiting: boolean;
  onShelf: (id: string) => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const [previewOk, setPreviewOk] = useState(true);
  const seconds = item.startedAt && now ? Math.max(0, Math.round((now - item.startedAt) / 1000)) : 0;
  const busy = item.phase === "preparing" || item.phase === "uploading" || item.phase === "reading";
  return (
    <li className="grid grid-cols-[72px_minmax(0,1fr)] gap-4 border-b border-rule py-3">
      <div className="relative h-[72px] w-[72px] overflow-hidden rounded-[3px] bg-ink/10">
        {previewOk ? (
          // eslint-disable-next-line @next/next/no-img-element -- local photo before upload
          <img src={item.preview} alt="" className="h-full w-full object-cover" onError={() => setPreviewOk(false)} />
        ) : (
          <span className="flex h-full items-center justify-center font-mono text-[10px] text-ink-3">HEIC</span>
        )}
        {item.phase === "reading" && (
          <span className="absolute inset-0 bg-ink/30">
            <span className="absolute inset-x-0 h-8 animate-[scan_1.8s_ease-in-out_infinite_alternate] bg-gradient-to-b from-transparent via-paper/50 to-transparent" />
          </span>
        )}
        {item.phase === "done" && <span className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-moss text-[11px] text-paper">✓</span>}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate text-[15px]">
            <span className="mr-2 font-mono text-xs text-ink-3">{n}</span>
            {item.file.name}
          </span>
          {item.phase === "ready" && !locked ? (
            <button type="button" onClick={onRemove} className="shrink-0 text-sm text-ink-3 hover:text-ink">
              Remove
            </button>
          ) : (
            <span className="shrink-0 text-xs text-ink-3">{mb(item.file.size)}</span>
          )}
        </div>
        {waiting ? (
          <p className="text-sm text-ink-3">Waiting for its turn…</p>
        ) : item.phase === "ready" ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-moss">Ready · {mb(item.file.size)}</span>
            {places.length > 0 && (
              <select
                value={item.locationId}
                disabled={locked}
                onChange={(e) => onShelf(e.target.value)}
                className="h-7 max-w-full min-w-0 rounded-[3px] border border-rule bg-paper-raised px-1.5 text-[13px] text-ink-2"
                aria-label={`Shelf for photo ${n}`}
              >
                <option value="">Decide later</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <p className={`text-sm ${item.phase === "failed" ? "text-accent" : item.phase === "done" ? "text-moss" : "text-ink-2"}`}>
            {STATUS[item.phase]}
            {item.phase === "uploading" && ` ${Math.round(item.progress * 100)}%`}
            {item.phase === "reading" && `… ${seconds}s · usually about half a minute`}
            {item.phase === "done" && item.outcome && ` · ${plural(item.outcome.spines, "spine")} found, ${item.outcome.recognised} recognised`}
            {item.phase === "failed" && item.error && `: ${item.error}`}
          </p>
        )}
        {busy && (
          <div className="h-1 overflow-hidden rounded-full bg-ink/10" aria-hidden>
            <div
              className={`h-full rounded-full bg-accent transition-[width] duration-300 ${item.phase === "reading" ? "animate-pulse" : ""}`}
              style={{ width: `${item.phase === "preparing" ? 8 : item.phase === "uploading" ? 10 + item.progress * 40 : Math.min(95, 50 + seconds * 1.5)}%` }}
            />
          </div>
        )}
        {item.phase === "done" && item.sessionId && (
          <Link href={`/snap/${item.sessionId}`} className="self-start text-sm font-medium text-accent hover:underline">
            Review →
          </Link>
        )}
        {item.phase === "failed" && item.file.size <= MAX_BYTES && !locked && (
          <button type="button" onClick={onRetry} className="self-start text-sm text-ink-2 underline underline-offset-4 hover:text-ink">
            Try again
          </button>
        )}
      </div>
    </li>
  );
}
