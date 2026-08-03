import { describe, expect, it } from "vitest";
import { HALL } from "@/lib/hall";

describe("Hall evidence records", () => {
  it("keeps a dated primary source on every historical outcome", () => {
    expect(HALL.cases).toHaveLength(4);
    for (const item of HALL.cases) {
      expect(item.source.label.length).toBeGreaterThan(8);
      expect(item.source.url).toMatch(/^https:\/\//);
      expect(item.source.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
