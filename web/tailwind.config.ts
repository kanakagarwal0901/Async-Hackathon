import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "-apple-system",
          "BlinkMacSystemFont",
          '"SF Pro Display"',
          '"SF Pro Text"',
          "system-ui",
          "sans-serif",
        ],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        apple: {
          ground: "#f5f5f7",
          surface: "#ffffff",
          well: "#f0f0f3",
          ink: "#1d1d1f",
          muted: "#5c5c62",
          faint: "#6e6e73",
          border: "#e5e5ea",
          rule: "#efeff4",
          blue: "#0071e3",
          blueHover: "#0077ed",
          dark: "#000000",
          darkSurface: "#161617",
          darkBorder: "#2c2c2e",
        },
      },
    },
  },
  plugins: [],
};

export default config;
