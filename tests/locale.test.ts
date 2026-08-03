import { describe, expect, it } from "vitest";
import { detectAppLocale, localeFromQuery } from "@/lib/locale";

describe("content locale", () => {
  it("detects mixed product names and Chinese briefs", () => {
    expect(detectAppLocale("CoursePicker 面向中国留学生", "在美国读本科的学生")).toBe(
      "zh-CN",
    );
  });

  it("does not flicker for one-off Han characters in an English brief", () => {
    expect(detectAppLocale("A course planner for students in 中国", "Berkeley students")).toBe(
      "en",
    );
  });

  it("accepts the explicit Hall locale query", () => {
    expect(localeFromQuery("zh-CN")).toBe("zh-CN");
    expect(localeFromQuery(undefined)).toBe("en");
  });
});
