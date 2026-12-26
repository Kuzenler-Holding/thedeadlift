import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        pit: {
          void: "#0C0D0B",
          steel: "#161814",
          slab: "#1D201A",
          border: "#2C3028",
          bone: "#E4E0D3",
          stencil: "#858479",
          signal: "#B8C94A",
          amber: "#D4A72C",
          blood: "#C62828",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Impact", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
