import type { ComponentCustomProperties } from '@vue/runtime-core'

declare module '@vue/runtime-core' {
  interface ComponentCustomProperties {
    uni: UniNamespace.Uni
  }
}

export type { ComponentCustomProperties }
