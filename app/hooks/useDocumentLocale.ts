"use client";

import { useEffect } from "react";
import type { AppLocale } from "@/lib/locale";

export function useDocumentLocale(locale: AppLocale): void {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = locale;
    return () => {
      root.lang = previous;
    };
  }, [locale]);
}
