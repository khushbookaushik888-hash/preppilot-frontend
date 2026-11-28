import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'production') {
    const env = loadEnv(mode, '.', '')
    for (const key of ['VITE_API_BASE_URL']) {
      const value = env[key]
      if (!value) {
        throw new Error(`${key} must be configured for a production build.`)
      }

      let url
      try {
        url = new URL(value)
      } catch {
        throw new Error(`${key} must be a valid HTTPS URL for a production build.`)
      }
      if (url.protocol !== 'https:') {
        throw new Error(`${key} must use HTTPS for a production build.`)
      }
    }
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})
