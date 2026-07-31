import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#12161f", soft: "#4a5464", faint: "#8b95a5" },
        paper: { DEFAULT: "#fbfaf8", card: "#ffffff", line: "#e6e3dd" },
        akzent: { DEFAULT: "#1b4d3e", soft: "#e7f0ec" },
        warn: { DEFAULT: "#8a5a00", soft: "#fdf3e0" },
      },
      fontFamily: { sans: ["ui-sans-serif", "system-ui", "Inter", "sans-serif"] },
    },
  },
  plugins: [],
} satisfies Config;
