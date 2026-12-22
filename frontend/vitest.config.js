import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// tests/ also covers backend/Code.js, so it lives next to both packages.
export default defineConfig({
  plugins: [react()],
  root: '..',
  test: {
    include: ['tests/**/*.test.{js,jsx}'],
    unstubGlobals: true,
  },
})
