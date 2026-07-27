import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@aphro/contracts': fileURLToPath(new URL('./packages/contracts/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['packages/**/*.spec.ts', 'cloud/**/*.spec.ts', 'apps/**/*.spec.ts'],
    coverage: { reporter: ['text', 'html'] },
  },
})

