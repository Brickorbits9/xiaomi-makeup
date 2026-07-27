const TOKEN_KEY = 'aphro-admin-token'

export const adminSession = {
  get token(): string { return localStorage.getItem(TOKEN_KEY) || '' },
  save(token: string): void { localStorage.setItem(TOKEN_KEY, token) },
  clear(): void { localStorage.removeItem(TOKEN_KEY) },
}
