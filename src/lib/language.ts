const NAMES = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** "German" for "de" or "ger"; nothing for codes nobody knows. */
export function languageName(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return NAMES.of(code) ?? null;
  } catch {
    return null;
  }
}
