import { NextResponse } from "next/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
} as const;

export function apiJson(body: unknown, init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) headers.set(name, value);
  return NextResponse.json(body, { ...init, headers });
}

export function apiNoContent(init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(NO_STORE_HEADERS)) headers.set(name, value);
  return new NextResponse(null, { ...init, status: init.status ?? 204, headers });
}

export function guardApiRequest(request: Request): NextResponse | undefined {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return apiJson(
      {
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Content-Type must be application/json.",
        retryable: false,
      },
      { status: 415 },
    );
  }

  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  const origin = request.headers.get("origin")?.trim();
  if (fetchSite === "cross-site" || (origin && !isSameOrigin(request, origin))) {
    return apiJson(
      {
        code: "CROSS_SITE_REQUEST",
        message: "Cross-site API requests are not allowed.",
        retryable: false,
      },
      { status: 403 },
    );
  }

  return undefined;
}

function isSameOrigin(request: Request, origin: string): boolean {
  try {
    const normalizedOrigin = new URL(origin).origin;
    if (normalizedOrigin === new URL(request.url).origin) return true;

    // Vercel may expose the public host through forwarding headers while the
    // request URL is normalized internally. Accept only that exact proxy origin.
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim();
    const host = forwardedHost || request.headers.get("host")?.trim();
    if (!host) return false;
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",", 1)[0]?.trim();
    const protocol = forwardedProto || new URL(request.url).protocol.replace(":", "");
    return normalizedOrigin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}
