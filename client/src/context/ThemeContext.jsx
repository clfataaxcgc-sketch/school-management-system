import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

// Single source of truth for the colour theme.
//  - "light" / "dark": explicit choice, saved in localStorage ("theme")
//  - "system": no saved choice -> follow the operating-system preference
// The attribute is first set by the inline script in index.html (before first
// paint, so nothing flashes); this provider keeps it in sync afterwards.
const ThemeContext = createContext(null);
const STORAGE_KEY = "theme";

const systemTheme = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

const readPreference = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
};

export function ThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readPreference);
  const [systemValue, setSystemValue] = useState(systemTheme);
  const theme = preference === "system" ? systemValue : preference;

  // React to OS theme changes while the preference is "system".
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return undefined;
    const onChange = (e) => setSystemValue(e.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
  }, [theme]);

  const setPreference = useCallback((next) => {
    const root = document.documentElement;
    root.classList.add("theme-transition"); // smooth, only while switching
    window.setTimeout(() => root.classList.remove("theme-transition"), 350);
    try {
      if (next === "system") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage blocked: the choice still applies for this session */
    }
    setPreferenceState(next);
  }, []);

  const toggle = useCallback(() => setPreference(theme === "dark" ? "light" : "dark"), [theme, setPreference]);

  const value = useMemo(() => ({ theme, preference, setPreference, toggle }), [theme, preference, setPreference, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
};
