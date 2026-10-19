import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./apps/miniapp/src', import.meta.url)),
      '@makeup-tool/contracts': fileURLToPath(new URL('./packages/contracts/src/index.ts', import.meta.url)),
      '@makeup-tool/validation': fileURLToPath(new URL('./packages/validation/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['packages/**/*.spec.ts', 'cloud/**/*.spec.ts', 'server/**/*.spec.ts', 'apps/**/*.spec.ts'],
    coverage: { reporter: ['text', 'html'] },
  },
})
