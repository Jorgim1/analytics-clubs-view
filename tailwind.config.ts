import type { Config } from "tailwindcss";

/**
 * Os tokens de cor sao expostos como CSS variables (definidas em globals.css e
 * sobrescritas por clube em HT009). Aqui apenas mapeamos as variaveis para
 * classes utilitarias do Tailwind, sem cores fixas.
 */
const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Tokens configuraveis por clube (HT003 / HT009)
        "brand-1": "rgb(var(--color-1) / <alpha-value>)",
        "brand-2": "rgb(var(--color-2) / <alpha-value>)",
        "brand-3": "rgb(var(--color-3) / <alpha-value>)",
        // Cor de texto calculada para contraste sobre cada token
        "on-1": "rgb(var(--on-color-1) / <alpha-value>)",
        "on-2": "rgb(var(--on-color-2) / <alpha-value>)",
        "on-3": "rgb(var(--on-color-3) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};

export default config;
