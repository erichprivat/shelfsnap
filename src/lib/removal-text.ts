import { plural } from "./labels";

/** What removing a room or shelf does to what's in it, which depends on whether anything is above it. */
export function removalText(node: { copyCount: number; children: { name: string }[] }, parentName: string | null) {
  const parts: string[] = [];
  if (node.copyCount > 0) {
    const books = plural(node.copyCount, "book");
    parts.push(parentName ? `${books} on it will move to ${parentName}.` : `${books} directly in it will be without a shelf.`);
  }
  const n = node.children.length;
  if (n > 0) {
    const inside = n === 1 ? node.children[0]!.name : `The ${n} shelves inside`;
    parts.push(parentName ? `${inside} will move to ${parentName}, books included.` : `${inside} will become ${n === 1 ? "a room of its own and keep its" : "rooms of their own and keep their"} books.`);
  }
  return parts.length ? parts.join(" ") : "It's empty.";
}
