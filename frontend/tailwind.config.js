/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#05070a", 900: "#0a0e14", 850: "#0e131b", 800: "#121924", 700: "#1a2330", 600: "#263142", 500: "#3a475b" },
        accent: { DEFAULT: "#22d3ee", soft: "#67e8f9", deep: "#0e7490" },
        reala: "#94a3b8",
        realb: "#2dd4bf",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
