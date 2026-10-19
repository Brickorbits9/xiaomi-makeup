/** Browser email verification is an alternative to SMS, never a fabricated phone binding. */
export function hasVerifiedAccount(account: { phoneBound?: boolean; emailBound?: boolean } | null | undefined, browser = false): boolean {
  return account?.phoneBound === true || browser && account?.emailBound === true
}
