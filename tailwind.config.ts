import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1a1a1a",
        paper: "#f4f6f8",
        card: "#ffffff",
        line: "#e5e5e5",
        navy: "#071422",
        pine: "#071422",
        copper: "#e30613",
        brand: "#e30613",
        occupied: "#c9a227",
        blocked: "#9f0a14",
        free: "#1f6b4a",
        aisle: "#0d2138",
      },
      fontFamily: {
        sans: ["Segoe UI", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["Cascadia Mono", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
