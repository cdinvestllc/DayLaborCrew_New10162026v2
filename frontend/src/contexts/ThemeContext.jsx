import React, { createContext, useContext, useState, useEffect } from "react";

const ThemeContext = createContext(null);
const UI_STYLES = new Set(["modern", "classic"]);

function readPreference(key, fallback, allowedValues) {
  try {
    const value = window.localStorage.getItem(key);
    return allowedValues ? (allowedValues.has(value) ? value : fallback) : (value || fallback);
  } catch {
    return fallback;
  }
}

function writePreference(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preferences are optional; storage may be disabled or unavailable.
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => readPreference("tdl_theme", "dark", new Set(["dark", "light"])));
  // Visual skin is independent of light/dark mode and affects presentation only.
  const [uiStyle, setUiStyle] = useState(() => readPreference("tdl_ui_style", "modern", UI_STYLES));

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    writePreference("tdl_theme", theme);
  }, [theme]);

  useEffect(() => {
    // Keep the DOM state constrained even if a caller supplies an unexpected value.
    const safeStyle = UI_STYLES.has(uiStyle) ? uiStyle : "modern";
    document.body.classList.toggle("ui-modern", safeStyle === "modern");
    document.documentElement.dataset.uiStyle = safeStyle;
    writePreference("tdl_ui_style", safeStyle);
    if (safeStyle !== uiStyle) setUiStyle(safeStyle);
  }, [uiStyle]);

  const toggleTheme = () => setTheme(t => t === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isDark: theme === "dark", uiStyle, setUiStyle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
};
