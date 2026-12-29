import { defineConfig } from 'wxt'
import tailwindcss from '@tailwindcss/vite'
import { originFor } from './origin'

const origin = originFor(process.env.WXT_API_ORIGIN)
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'FirstPatch',
    host_permissions: [new URL(origin).protocol + '//' + new URL(origin).hostname + '/*'],
  },
  vite: () => ({ plugins: [tailwindcss()], define: { __FIRSTPATCH_ORIGIN__: JSON.stringify(origin) } }),
})
