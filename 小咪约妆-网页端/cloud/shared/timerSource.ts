/** Only platform-injected context/environment may authorize a background run. */
export function trustedTimerSource(wxSource: unknown, platformSource = process.env.TRIGGER_SRC): boolean {
  return wxSource === 'wx_trigger' || platformSource === 'timer'
}
