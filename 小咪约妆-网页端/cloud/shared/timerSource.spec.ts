import { describe, expect, it } from 'vitest'
import { trustedTimerSource } from './timerSource'

describe('scheduled reminder source', () => {
  it('accepts only the platform timer markers', () => {
    expect(trustedTimerSource('wx_trigger', '')).toBe(true)
    expect(trustedTimerSource('', 'timer')).toBe(true)
    expect(trustedTimerSource('', '')).toBe(false)
    expect(trustedTimerSource('wx_client', '')).toBe(false)
    expect(trustedTimerSource({ Source: 'wx_trigger', Type: 'Timer' }, '')).toBe(false)
  })
})
