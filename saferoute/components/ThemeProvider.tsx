"use client";

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

export type ResolvedTheme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "sr_theme";

interface ThemeContextValue {
  theme: ResolvedTheme;
  preference: ThemePreference;
  mounted: boolean;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  preference: "system",
  mounted: false,
  setThemePreference: () => undefined,
  toggleTheme: () => undefined,
});

const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) listener();
}

function readStoredPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage read failure
  }
  return "system";
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getResolvedSnapshot(): ResolvedTheme {
  const pref = readStoredPreference();
  return pref === "system" ? getSystemTheme() : pref;
}

function applyThemeToDom(resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  root.style.colorScheme = resolved;
}

function subscribeTheme(onChange: () => void) {
  listeners.add(onChange);
  const mq =
    typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const handleMedia = () => {
    if (readStoredPreference() === "system") {
      applyThemeToDom(getSystemTheme());
    }
    onChange();
  };
  mq?.addEventListener("change", handleMedia);
  return () => {
    listeners.delete(onChange);
    mq?.removeEventListener("change", handleMedia);
  };
}

const subscribeNever = () => () => undefined;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mounted = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false
  );
  const preference = useSyncExternalStore<ThemePreference>(
    subscribeTheme,
    readStoredPreference,
    () => "system"
  );
  const theme = useSyncExternalStore<ResolvedTheme>(
    subscribeTheme,
    getResolvedSnapshot,
    () => "light"
  );

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    try {
      if (pref === "system") {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, pref);
      }
    } catch {
      // Non-fatal storage error
    }
    applyThemeToDom(pref === "system" ? getSystemTheme() : pref);
    notifyListeners();
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ResolvedTheme = getResolvedSnapshot() === "dark" ? "light" : "dark";
    setThemePreference(next);
  }, [setThemePreference]);

  return (
    <ThemeContext.Provider
      value={{ theme, preference, mounted, setThemePreference, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
