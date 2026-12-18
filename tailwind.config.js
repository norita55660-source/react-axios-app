/** @type {import('tailwindcss').Config} */
export default {
  content: ["./client/index.html", "./client/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "rgb(var(--bg-0) / <alpha-value>)", 900: "rgb(var(--bg-1) / <alpha-value>)", 800: "rgb(var(--bg-2) / <alpha-value>)" },
        accent: { DEFAULT: "rgb(var(--accent) / <alpha-value>)", 2: "rgb(var(--accent-2) / <alpha-value>)", soft: "rgb(var(--accent-soft) / <alpha-value>)" },
        lav: "#d9c8ff",
      },
      fontFamily: {
        display: ['"Fraunces Variable"', "Georgia", "serif"],
        sans: ['"Plus Jakarta Sans Variable"', "system-ui", "sans-serif"],
      },
      borderRadius: { "4xl": "2rem" },
      boxShadow: {
        glass: "0 1px 0 0 rgba(255,255,255,.10) inset, 0 20px 50px -20px rgba(10,0,30,.65)",
        glow: "0 0 0 1px rgb(var(--accent) / .45), 0 0 28px -4px rgb(var(--accent) / .55)",
      },
      keyframes: {
        floaty: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-10px)" } },
        pop: { "0%": { transform: "scale(.6)" }, "70%": { transform: "scale(1.15)" }, "100%": { transform: "scale(1)" } },
      },
      animation: { floaty: "floaty 7s ease-in-out infinite", pop: "pop .35s ease-out" },
    },
  },
  plugins: [],
};
