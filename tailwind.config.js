/** @type {import('tailwindcss').Config} */
// Renkler CSS değişkenlerinden okunur (bkz. globals.css): açık "kağıt" teması varsayılan,
// .theme-dark sınıfı (kenar çubuğu, login, masa kartları) koyu paleti uygular.
const c = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

module.exports = {
  content: [
    "./src/app/**/*.{js,jsx}",
    "./src/components/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        white: c("white"),
        paper: c("paper"),
        deep: c("deep"),
        burgundy: { DEFAULT: c("burgundy"), light: c("burgundy-light"), dark: c("burgundy-dark") },
        gold: { DEFAULT: c("gold"), light: c("gold-light"), dark: c("gold-dark") },
        ink: { DEFAULT: c("ink"), soft: c("ink-soft"), card: c("ink-card"), border: c("ink-border") },
        edge: c("edge"),
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 4px 0 0 rgb(var(--c-edge))",
        glow: "0 3px 0 0 rgb(var(--c-edge))",
        pop: "5px 5px 0 0 rgb(var(--c-edge))",
      },
      borderRadius: {
        xl2: "1.1rem",
      },
      keyframes: {
        pulseSoft: {
          "0%, 100%": { opacity: 1 },
          "50%": { opacity: 0.55 },
        },
      },
      animation: {
        pulseSoft: "pulseSoft 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
