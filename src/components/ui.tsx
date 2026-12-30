import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "ink" | "line" | "quiet";
const base = "inline-flex items-center justify-center gap-2 text-left font-semibold leading-tight transition-colors disabled:pointer-events-none disabled:border-sunk disabled:bg-sunk disabled:text-ink-2";
const sizes = { sm: "min-h-11 px-3.5 py-2 text-[15px] sm:min-h-10", md: "min-h-11 px-4 py-2.5 text-[15px]", lg: "min-h-13 px-6 py-3 text-[17px]" };
const variants: Record<Variant, string> = {
  /** The one main thing to do. */
  ink: "border-2 border-ink bg-ink text-paper hover:border-pin hover:bg-pin hover:text-on-pin",
  /** Anything else worth a button. */
  line: "border-2 border-ink text-ink hover:bg-ink hover:text-paper",
  /** Cancel, skip, and other ways out. */
  quiet: "border-2 border-transparent px-1! text-ink underline underline-offset-4 hover:decoration-pin hover:decoration-[3px] disabled:bg-transparent",
};

type BtnProps = { variant?: Variant; size?: keyof typeof sizes };

/** For the rare plain <a> that has to look like a button. */
export const buttonClass = ({ variant = "ink", size = "md" }: BtnProps = {}) => `${base} ${sizes[size]} ${variants[variant]}`;

export function Button({ variant = "ink", size = "md", className = "", ...rest }: ComponentProps<"button"> & BtnProps) {
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...rest} />;
}

export function LinkButton({ variant = "ink", size = "md", className = "", ...rest }: ComponentProps<typeof Link> & BtnProps) {
  return <Link className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...rest} />;
}

export const inputClass = "min-h-12 w-full border-2 border-ink bg-paper px-3 py-2 text-base text-ink placeholder:text-ink-2 placeholder:opacity-100 disabled:border-sunk disabled:text-ink-2";

export function Input({ className = "", ...rest }: ComponentProps<"input">) {
  return <input className={`${inputClass} ${className}`} {...rest} />;
}

export function Textarea({ className = "", ...rest }: ComponentProps<"textarea">) {
  return <textarea className={`${inputClass} leading-relaxed ${className}`} {...rest} />;
}

const CHEVRON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M0 0h10L5 6z' fill='%23788a82'/%3E%3C/svg%3E\")";

export function Select({ className = "", ...rest }: ComponentProps<"select">) {
  return <select className={`${inputClass} appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat pr-9 ${className}`} style={{ backgroundImage: CHEVRON }} {...rest} />;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="text-sm text-ink-2">{hint}</span>}
    </label>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-baseline gap-2 text-[15px] font-medium text-pin-text">
      <span className="size-2.5 shrink-0 rounded-full bg-pin" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Page title block: the title, an optional line of context, and what you can do here. */
export function PageHead({ title, children, actions }: { title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 flex-col gap-3">
        <h1 className="display text-[2.1rem] sm:text-[2.75rem]">{title}</h1>
        {children && <div className="max-w-xl text-[17px] text-ink-2">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** A named part of a page. */
export function Section({ title, action, children, id }: { title: ReactNode; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="flex min-w-0 scroll-mt-24 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="display text-[1.4rem]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const TICKS = 50;

/** Progress as a ruler: how much of the goal is measured off so far, with a pin at the current mark. */
export function ProgressBar({ done, goal, label, className = "" }: { done: number; goal: number; label?: string; className?: string }) {
  const at = 6 + (goal > 0 ? Math.min(1, done / goal) : 0) * 588;
  let ticks = "";
  for (let i = 0; i <= TICKS; i++) ticks += `M${(6 + (i * 588) / TICKS).toFixed(1)} 40V${i % 10 === 0 ? 20 : i % 5 === 0 ? 26 : 31}`;
  return (
    <div className={`max-w-xl ${className}`} role="progressbar" aria-label={label ?? "Progress"} aria-valuenow={Math.min(done, goal)} aria-valuemin={0} aria-valuemax={goal}>
      <svg viewBox="0 0 600 44" className="h-auto w-full overflow-visible" aria-hidden>
        <path d="M6 40H594" stroke="var(--ink)" strokeWidth="2.5" />
        <path d={`M6 40H${at}`} stroke="var(--pin)" strokeWidth="7" />
        <path d={ticks} stroke="var(--ink)" strokeWidth="1.8" />
        <path d={`M${at} 40V8`} stroke="var(--pin)" strokeWidth="4" />
        <circle cx={at} cy="9" r="9" fill="var(--pin)" />
      </svg>
    </div>
  );
}

/** Links between the pages of one section, e.g. Books, Lists and Rooms in the library. */
export function Tabs({ label, items, current }: { label: string; items: { href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label={label} className="flex w-fit max-w-full gap-1 overflow-x-auto bg-lining p-1 [scrollbar-width:none]">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.href === current ? "page" : undefined} className="choice">
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
