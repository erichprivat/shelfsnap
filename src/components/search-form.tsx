import { Button, Input } from "./ui";

/** A search box that works as a plain link: submitting it reloads the page with ?q=. */
export function SearchForm({ action, q, label, keep = {} }: { action: string; q: string; label: string; keep?: Record<string, string> }) {
  return (
    <form action={action} role="search" className="flex w-full sm:max-w-sm">
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <Input type="search" name="q" defaultValue={q} placeholder={label} aria-label={label} maxLength={120} className="border-r-0" />
      <Button className="shrink-0">Search</Button>
    </form>
  );
}
