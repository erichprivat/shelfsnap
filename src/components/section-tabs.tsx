import { Tabs } from "./ui";

const LIBRARY = [
  { href: "/library", label: "Books" },
  { href: "/lists", label: "Lists" },
  { href: "/places", label: "Rooms" },
];
const ADD = [
  { href: "/snap", label: "Snap a shelf" },
  { href: "/add", label: "Find a book" },
  { href: "/import", label: "Import" },
];

export const LibraryTabs = ({ current }: { current: "/library" | "/lists" | "/places" }) => <Tabs label="Library" items={LIBRARY} current={current ?? ""} />;
export const AddTabs = ({ current }: { current?: "/snap" | "/add" | "/import" }) => <Tabs label="Ways to add books" items={ADD} current={current ?? ""} />;
