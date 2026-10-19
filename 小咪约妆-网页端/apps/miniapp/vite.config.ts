import { defineConfig, type Plugin } from 'vite'
import { createReadStream } from 'node:fs'
import { createRequire } from 'node:module'
import { cp, stat } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import uni from '@dcloudio/vite-plugin-uni'
import { prepareVisionAssets, visionRoot } from '../../scripts/prepare-vision-assets.mjs'

function localVisionAssets(): Plugin {
  let outputDirectory = ''
  let assetsDirectory = 'assets'
  return {
    name: 'xiami-h5-local-vision-assets',
    apply: () => process.env.UNI_PLATFORM === 'h5',
    async configResolved(config) {
      await prepareVisionAssets()
      outputDirectory = resolve(config.root, config.build.outDir)
      assetsDirectory = config.build.assetsDir
    },
    outputOptions(options) {
      const originalChunkFileNames = options.chunkFileNames
      return {
        ...options,
        chunkFileNames(chunk) {
          if (chunk.name === 'vision-engine') return `${assetsDirectory}/vision-engine.[hash].js`
          return typeof originalChunkFileNames === 'function' ? originalChunkFileNames(chunk) : originalChunkFileNames || `${assetsDirectory}/[name].[hash].js`
        },
      }
    },
    configureServer(server) {
      server.middlewares.use('/vision', async (request, response, next) => {
        try {
          const relative = decodeURIComponent((request.url || '/').split('?')[0] || '/')
          const target = resolve(visionRoot, `.${relative}`)
          if (!target.startsWith(`${visionRoot}${sep}`) || !(await stat(target)).isFile()) return next()
          response.setHeader('Content-Type', target.endsWith('.wasm') ? 'application/wasm' : target.endsWith('.js') ? 'application/javascript' : target.endsWith('.json') ? 'application/json' : 'application/octet-stream')
          createReadStream(target).pipe(response)
        } catch { next() }
      })
    },
    async closeBundle() {
      if (outputDirectory) await cp(visionRoot, resolve(outputDirectory, 'vision'), { recursive: true })
    },
  }
}

export default defineConfig({
  envDir: '../../',
  plugins: [uni(), localVisionAssets()],
  ...(process.env.UNI_PLATFORM === 'h5' ? {
    // Resolve pnpm packages from their real location so SDK transitive
    // dependencies are found rather than searched beside workspace symlinks.
    resolve: {
      preserveSymlinks: false,
      alias: [{ find: /^@cloudbase\/js-sdk$/, replacement: resolve(dirname(createRequire(import.meta.url).resolve('@cloudbase/js-sdk')), 'index.esm.js') }],
    },
    build: {
      rollupOptions: {
        output: {
          // uni's inferred ../../node_modules chunk name becomes a bare "..-..."
          // import after sanitizing. Give this lazy H5-only engine a safe name.
          manualChunks(id: string) {
            if (id.includes('/@mediapipe/tasks-vision/') || id.includes('/@mediapipe+tasks-vision@')) return 'vision-engine'
          },
        },
      },
    },
  } : {}),
  optimizeDeps: {
    exclude: ['@makeup-tool/contracts', '@makeup-tool/validation'],
  },
})
