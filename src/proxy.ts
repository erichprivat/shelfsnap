import { NextResponse, type NextRequest } from "next/server";
import { PATH_HEADER } from "@/lib/next-path";

const canonical = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL) : null;

/** Pages can't see their own address, so it is passed along: a signed-out reader comes back to it after signing in. */
function onward(request: NextRequest) {
  const headers = new Headers(request.headers);
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) headers.delete(PATH_HEADER);
  else headers.set(PATH_HEADER, pathname + search);
  return NextResponse.next({ request: { headers } });
}

/**
 * Sends visitors on the platform hostname (*.fly.dev) or www. to the canonical domain, so sign-in
 * cookies and auth origin checks always see one host. Health checks arrive on the machine's
 * internal address and are left alone.
 */
export function proxy(request: NextRequest) {
  if (!canonical || request.nextUrl.pathname === "/api/health") return onward(request);
  const host = request.headers.get("host")?.split(":")[0] ?? "";
  if (host === canonical.hostname) return onward(request);
  if (host.endsWith(".fly.dev") || host === `www.${canonical.hostname}`) {
    const target = new URL(request.nextUrl.pathname + request.nextUrl.search, canonical);
    return NextResponse.redirect(target, 308);
  }
  return onward(request);
}

export const config = {
  matcher: "/((?!_next/static|_next/image).*)",
};
