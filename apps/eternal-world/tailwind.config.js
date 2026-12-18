/** @type {import('tailwindcss').Config} */
export default {
  content: ["./client/index.html", "./client/src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 900: "#0b0d14", 800: "#121522", 700: "#1a1e30", 600: "#252a42", 500: "#343a5a" },
        gold: { 300: "#ffe29a", 400: "#f7c75b", 500: "#e0a526", 600: "#b07d12" },
        aether: { 300: "#9fd8ff", 400: "#5fb8ff", 500: "#2f8fe0" },
      },
      fontFamily: { display: ['"Cinzel"', "serif"] },
      screens: { short: { raw: "(max-height: 500px)" } }, // 휴대폰 가로 화면
    },
  },
  plugins: [],
};
