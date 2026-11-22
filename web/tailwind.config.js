/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        slack: {
          sidebar: "#3F0E40",
          sidebarHover: "#350d36",
          sidebarActive: "#1164A3",
          channelSelected: "#1164A3",
          presence: "#2BAC76",
          unread: "#ECB22E",
          border: "#E2E8F0"
        }
      }
    },
  },
  plugins: [],
}
