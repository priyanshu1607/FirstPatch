import { defineConfig } from 'wxt'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: { name: 'FirstPatch', host_permissions: ['http://127.0.0.1/*'] },
  vite: () => ({ plugins: [tailwindcss()] })
})
