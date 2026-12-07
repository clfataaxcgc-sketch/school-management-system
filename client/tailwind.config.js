import daisyui from "daisyui";

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  // `dark:` utilities follow the same attribute daisyUI uses, so the theme
  // switcher drives both systems from one place (ThemeContext).
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [daisyui],
  daisyui: {
    logs: false,
    themes: [
      {
        light: {
          primary: "#4f46e5",
          secondary: "#7c3aed",
          accent: "#0ea5e9",
          neutral: "#1e293b",
          "base-100": "#ffffff",
          "base-200": "#f1f5f9",
          "base-300": "#e2e8f0",
          info: "#0ea5e9",
          success: "#16a34a",
          warning: "#f59e0b",
          error: "#ef4444",
        },
      },
      {
        dark: {
          primary: "#818cf8",
          secondary: "#a78bfa",
          accent: "#38bdf8",
          neutral: "#334155",
          "base-100": "#0f172a",
          "base-200": "#0b1220",
          "base-300": "#1e293b",
          info: "#38bdf8",
          success: "#4ade80",
          warning: "#fbbf24",
          error: "#f87171",
        },
      },
    ],
    darkTheme: "dark",
  },
};
