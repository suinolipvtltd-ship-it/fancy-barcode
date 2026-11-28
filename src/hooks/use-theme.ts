"use client";

import * as React from "react";

export type Theme = "light" | "dark" | "system";

const STORAGE_KEY = "fancy-barcode-theme";

function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored === "light" || stored === "dark" || stored === "system"
    ? stored
    : "system";
}

function applyThemeToDocument(newTheme: Theme) {
  const root = window.document.documentElement;
  root.classList.remove("light", "dark");

  if (newTheme === "system") {
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")
      .matches
      ? "dark"
      : "light";
    root.classList.add(systemTheme);
  } else {
    root.classList.add(newTheme);
  }
}

/**
 * Lightweight theme hook (ported from Horizon Sync's `useTheme`) that keeps
 * the same `{ theme, setTheme, applyTheme }` API without pulling in zustand.
 */
export function useTheme() {
  const [theme, setThemeState] = React.useState<Theme>("system");

  React.useEffect(() => {
    setThemeState(getStoredTheme());
  }, []);

  const applyTheme = React.useCallback((newTheme: Theme) => {
    applyThemeToDocument(newTheme);
  }, []);

  const setTheme = React.useCallback((newTheme: Theme) => {
    window.localStorage.setItem(STORAGE_KEY, newTheme);
    setThemeState(newTheme);
    applyThemeToDocument(newTheme);
  }, []);

  return { theme, setTheme, applyTheme };
}
