"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { createPlaceAction, deletePlaceAction, movePlaceAction, renamePlaceAction, reorderPlaceAction } from "@/app/actions/places";
import { Button, ErrorText, Input, Select } from "@/components/ui";
import type { LocationNode } from "@/domain/locations";
import { plural } from "@/lib/labels";
import { removalText } from "@/lib/removal-text";
import { useAction } from "@/lib/use-action";

const MAX_DEPTH = 4;

type Target = { id: string; label: string };

const total = (n: LocationNode): number => n.copyCount + n.children.reduce((s, c) => s + total(c), 0);
const idsIn = (n: LocationNode): string[] => [n.id, ...n.children.flatMap(idsIn)];
const flatten = (nodes: LocationNode[], prefix = ""): Target[] => nodes.flatMap((n) => [{ id: n.id, label: prefix + n.name }, ...flatten(n.children, `${prefix}${n.name}, `)]);

export function PlacesEditor({ tree }: { tree: LocationNode[] }) {
  const all = flatten(tree);
  return (
    <div className="flex flex-col gap-3">
      {tree.length === 0 && (
        <div className="drawer flex flex-col gap-2 p-5 sm:p-8">
          <h2 className="display text-[1.6rem]">Start with a room</h2>
          <p>Add the living room, then the bookcase in it, then its shelves from top to bottom.</p>
        </div>
      )}
      {tree.length > 0 && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {tree.map((room, i) => (
            <section key={room.id} aria-label={room.name} className="drawer flex flex-col gap-1 sm:p-5">
              <Place node={room} depth={0} at={i} of={tree.length} parentName={null} all={all} />
            </section>
          ))}
        </div>
      )}
      <AddPlace parentId={null} label="Add a room" placeholder="Living room" />
    </div>
  );
}

function Place({ node, depth, at, of, parentName, all }: { node: LocationNode; depth: number; at: number; of: number; parentName: string | null; all: Target[] }) {
  const { pending, error, go, setError } = useAction();
  const [mode, setMode] = useState<"idle" | "open" | "rename" | "move" | "delete" | "add">("idle");
  const [name, setName] = useState(node.name);
  const [into, setInto] = useState("");
  const count = total(node);
  const isRoom = depth === 0;
  const inside = new Set(idsIn(node));
  const targets = all.filter((p) => !inside.has(p.id) && p.id !== node.parentId);
  const close = () => {
    setMode("idle");
    setName(node.name);
    setInto("");
    setError(null);
  };
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className={`flex min-w-0 flex-col gap-3 ${isRoom ? "pb-2" : "bg-paper px-3 py-1"}`} style={depth > 1 ? { marginLeft: (depth - 1) * 16 } : undefined}>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            {isRoom ? <h2 className="display text-[1.6rem]">{node.name}</h2> : <p className="font-semibold break-words">{node.name}</p>}
            <p className="data">{count ? plural(count, "book") : "Empty"}</p>
          </div>
          <Button size="sm" variant="quiet" className="shrink-0" aria-expanded={mode !== "idle"} aria-label={`${mode === "idle" ? "Change" : "Close"} ${node.name}`} onClick={() => (mode === "idle" ? setMode("open") : close())}>
            {mode === "idle" ? "Change" : "Close"}
          </Button>
        </div>
        {mode === "open" && (
          <div className="flex flex-wrap gap-2 pb-2">
            <Button size="sm" variant="line" onClick={() => setMode("rename")}>
              Rename
            </Button>
            {of > 1 && (
              <>
                <Button size="sm" variant="line" disabled={pending || at === 0} aria-label={`Move ${node.name} up`} onClick={() => go(() => reorderPlaceAction(node.id, -1))}>
                  Up
                </Button>
                <Button size="sm" variant="line" disabled={pending || at === of - 1} aria-label={`Move ${node.name} down`} onClick={() => go(() => reorderPlaceAction(node.id, 1))}>
                  Down
                </Button>
              </>
            )}
            {(targets.length > 0 || !isRoom) && (
              <Button size="sm" variant="line" onClick={() => setMode("move")}>
                Move elsewhere
              </Button>
            )}
            {!isRoom && depth < MAX_DEPTH - 1 && (
              <Button size="sm" variant="line" onClick={() => setMode("add")}>
                Add a shelf inside
              </Button>
            )}
            <Button size="sm" variant="line" onClick={() => setMode("delete")}>
              Remove
            </Button>
            <Link href={`/snap?place=${node.id}`} className="link self-center px-1 py-2 text-[15px]">
              Snap it
            </Link>
          </div>
        )}
        {mode === "rename" && (
          <form
            className="flex flex-wrap gap-2 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() && !pending) go(() => renamePlaceAction(node.id, name), () => setMode("idle"));
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && close()} aria-label={`New name for ${node.name}`} autoFocus maxLength={60} className="min-w-0 flex-1 basis-40" />
            <Button disabled={pending || !name.trim()}>Save</Button>
            <Button type="button" variant="quiet" onClick={close}>
              Cancel
            </Button>
          </form>
        )}
        {mode === "move" && (
          <form
            className="flex flex-wrap items-end gap-2 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (into && !pending) go(() => movePlaceAction(node.id, into === "__top" ? null : into), close);
            }}
          >
            <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1.5">
              <span className="label">Move {node.name} into</span>
              <Select value={into} onChange={(e) => setInto(e.target.value)} autoFocus>
                <option value="" disabled>
                  Choose where
                </option>
                {!isRoom && <option value="__top">No room, it stands alone</option>}
                {targets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </label>
            <Button disabled={pending || !into} className="min-h-12">
              Move
            </Button>
            <Button type="button" variant="quiet" className="min-h-12" onClick={close}>
              Cancel
            </Button>
          </form>
        )}
        {mode === "delete" && (
          <div className="flex flex-col gap-2 pb-2">
            <p>
              <b>Remove {node.name}?</b> {removalText(node, parentName)} {count > 0 && "No books are deleted."}
            </p>
            <div className="flex gap-3">
              <Button size="sm" disabled={pending} onClick={() => go(() => deletePlaceAction(node.id))}>
                Remove
              </Button>
              <Button size="sm" variant="quiet" onClick={close}>
                Keep it
              </Button>
            </div>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      {node.children.map((c, i) => (
        <Place key={c.id} node={c} depth={depth + 1} at={i} of={node.children.length} parentName={node.name} all={all} />
      ))}
      {mode === "add" && (
        <div style={{ marginLeft: depth * 16 }}>
          <AddPlace parentId={node.id} label="" placeholder="Shelf 1" startOpen onClose={close} />
        </div>
      )}
      {isRoom && <AddPlace parentId={node.id} label="Add a bookcase or shelf" placeholder={node.children.length ? `Shelf ${node.children.length + 1}` : "Tall bookcase"} />}
    </div>
  );
}

function AddPlace({ parentId, label, placeholder, startOpen = false, onClose }: { parentId: string | null; label: string; placeholder: string; startOpen?: boolean; onClose?: () => void }) {
  const { pending, error, go } = useAction();
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState("");
  const field = useRef<HTMLInputElement>(null);
  if (!open) {
    return (
      <Button variant={parentId ? "quiet" : "ink"} className="self-start" onClick={() => setOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form
      className="flex max-w-xl flex-col gap-2 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || !name.trim()) return;
        // Stays open, ready for the next shelf.
        go(() => createPlaceAction(name, parentId), () => {
          setName("");
          requestAnimationFrame(() => field.current?.focus());
        });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Input ref={field} value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} aria-label={parentId ? "Name of the bookcase or shelf" : "Name of the room"} autoFocus maxLength={60} className="min-w-0 flex-1 basis-40" />
        <Button disabled={pending || !name.trim()}>Add</Button>
        <Button type="button" variant="quiet" onClick={() => (onClose ? onClose() : setOpen(false))}>
          Done
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
