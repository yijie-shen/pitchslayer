export type AppLocale = "en" | "zh-CN";

const HAN_PATTERN = /\p{Script=Han}/gu;

export function detectAppLocale(...parts: Array<string | null | undefined>): AppLocale {
  const text = parts.filter(Boolean).join(" ");
  const hanCount = text.match(HAN_PATTERN)?.length ?? 0;
  return hanCount >= 4 ? "zh-CN" : "en";
}

export function isChineseLocale(locale: AppLocale): boolean {
  return locale === "zh-CN";
}

export function localize(locale: AppLocale, english: string, chinese: string): string {
  return isChineseLocale(locale) ? chinese : english;
}

export function localeFromQuery(value: string | string[] | undefined): AppLocale {
  const normalized = Array.isArray(value) ? value[0] : value;
  return normalized === "zh" || normalized === "zh-CN" ? "zh-CN" : "en";
}

export function localizedRuntimeError(
  locale: AppLocale,
  message: string,
  scope: "verdict" | "combat",
): string {
  if (!message || !isChineseLocale(locale)) return message;
  const normalized = message.toLowerCase();
  if (normalized.includes("rate") || normalized.includes("too many")) {
    return "请求过于频繁，请稍后再试。";
  }
  if (normalized.includes("timeout") || normalized.includes("timed out")) {
    return "模型响应超时，请重试。";
  }
  if (normalized.includes("session") || normalized.includes("brief")) {
    return "答辩会话已失效，请返回并重新生成判决。";
  }
  return scope === "verdict"
    ? "暂时无法生成判决，请重试。"
    : "本次回答未能完成评分，内容仍保留在输入框中，请重试。";
}
