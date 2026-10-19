import { createSSRApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles/global.scss'
// #ifdef H5
import { installH5AssetRecovery } from './utils/h5AssetRecovery'
// #endif

export function createApp() {
  // #ifdef H5
  installH5AssetRecovery()
  // #endif
  const app = createSSRApp(App)
  app.use(createPinia())
  return { app }
}

