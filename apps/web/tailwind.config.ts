import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#071426",
          900: "#0A1D37",
          800: "#102A4C",
          700: "#173A64"
        },
        emerald: {
          50: "#ECFDF5",
          100: "#D1FAE5",
          500: "#0F9D7A",
          600: "#0E7C66",
          700: "#0B6353"
        },
        gold: {
          100: "#F6ECD3",
          300: "#E3C77F",
          400: "#D4B264",
          500: "#C9A24B"
        },
        cream: "#F7F4EE",
        slateink: "#1E293B"
      },
      fontFamily: {
        display: ['"Iowan Old Style"', '"Palatino Linotype"', '"Book Antiqua"', "Georgia", "serif"],
        sans: ['"Inter"', '"Segoe UI"', "system-ui", "-apple-system", "sans-serif"]
      },
      boxShadow: {
        card: "0 1px 2px rgba(10,29,55,0.05), 0 12px 32px -16px rgba(10,29,55,0.18)",
        lift: "0 24px 60px -24px rgba(10,29,55,0.35)"
      },
      backgroundImage: {
        "hero-grid":
          "radial-gradient(circle at 20% 10%, rgba(14,124,102,0.22), transparent 45%), radial-gradient(circle at 85% 20%, rgba(201,162,75,0.16), transparent 40%)"
      }
    }
  },
  plugins: []
};

export default config;
