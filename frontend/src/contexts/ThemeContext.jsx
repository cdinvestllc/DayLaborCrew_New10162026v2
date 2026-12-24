import React, { createContext, useContext, useState, useEffect } from "react";

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem("tdl_theme") || "dark");
  // Visual skin is independent of light/dark mode and affects presentation only.
  const [uiStyle, setUiStyle] = useState(() => localStorage.getItem("tdl_ui_style") || "modern");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("tdl_theme", theme);
  }, [theme]);

  useEffect(() => {
    document.body.classList.toggle("ui-modern", uiStyle === "modern");
    document.documentElement.dataset.uiStyle = uiStyle;
    localStorage.setItem("tdl_ui_style", uiStyle);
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
