export function navigate(path: string, params: Record<string, string | number | undefined> = {}) {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')
  return uni.navigateTo({ url: query ? `${path}?${query}` : path })
}

export function switchTab(path: string) {
  return uni.switchTab({ url: path })
}

