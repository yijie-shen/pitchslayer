import { describe, expect, it } from "vitest";
import nextConfig from "../next.config.mjs";

describe("application security headers", () => {
  it("sets a restrictive CSP and baseline browser protections on every route", async () => {
    expect(nextConfig.headers).toBeTypeOf("function");
    const rules = await nextConfig.headers!();
    const allRoutes = rules.find((rule) => rule.source === "/(.*)");
    const headers = Object.fromEntries(
      (allRoutes?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]),
    );

    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");

    const apiRoutes = rules.find((rule) => rule.source === "/api/:path*");
    const apiHeaders = Object.fromEntries(
      (apiRoutes?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]),
    );
    expect(apiHeaders["cache-control"]).toContain("no-store");
  });
});
