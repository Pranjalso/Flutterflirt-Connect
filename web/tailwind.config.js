/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          rail: '#0B0F19',        // Deepest navy workspace rail
          sidebar: '#111827',     // Dark slate gray channels sidebar
          sidebarHover: '#1F2937',// Hover channel row
          sidebarActive: '#2563EB',// Selected channel background
          primary: '#6366F1',     // Modern Indigo accent
          primaryHover: '#4F46E5',// Indigo hover
          canvas: '#F8FAFC',      // Slate-50 crisp message feed background
          border: '#E2E8F0',      // Neutral border
          text: '#0F172A',        // Main dark slate text
          muted: '#64748B',       // Muted subtext
          online: '#10B981',      // Emerald online status dot
          away: '#F59E0B',        // Amber away dot
          unread: '#F43F5E',      // Rose unread notification badge
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
