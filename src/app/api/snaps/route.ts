import { DomainError } from "@/domain/errors";
import { getSession } from "@/server/auth";
import { uploadSnap } from "@/server/snaps";

/**
 * Receives one shelf photo and opens a snap for it, without reading it yet. A plain endpoint rather
 * than a server action so the browser can report upload progress.
 */
export async function POST(request: Request) {
  // Only this site's own pages may upload: the session cookie alone isn't proof of intent.
  const origin = request.headers.get("origin");
  // Sandboxed pages send the word "null", which is no page of ours either.
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) return Response.json({ ok: false, error: "Not allowed" }, { status: 403 });
  const session = await getSession();
  if (!session) return Response.json({ ok: false, error: "Sign in again to upload photos" }, { status: 401 });
  try {
    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File)) throw new DomainError("invalid_input", "Choose a photo of your shelf");
    const locationId = typeof form.get("locationId") === "string" && form.get("locationId") ? String(form.get("locationId")) : null;
    const snap = await uploadSnap(session.user, file, locationId);
    return Response.json({ ok: true, id: snap.id });
  } catch (e) {
    if (e instanceof DomainError) return Response.json({ ok: false, error: e.message }, { status: e.code === "limit_reached" ? 429 : 400 });
    console.error("Snap upload failed", e);
    return Response.json({ ok: false, error: "Something went wrong uploading that photo. Try again." }, { status: 500 });
  }
}
