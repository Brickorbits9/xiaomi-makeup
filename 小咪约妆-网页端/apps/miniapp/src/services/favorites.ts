import { callCloud } from './api'

export function getWebFavorites(): Promise<string[]> { return callCloud('favorites', 'list', {}) }
export function setWebFavorite(id: string, selected: boolean): Promise<string[]> { return callCloud('favorites', 'set', { id, selected }) }
/** Called only after the user confirms importing this browser's legacy list. */
export function importWebFavorites(ids: string[]): Promise<string[]> { return callCloud('favorites', 'import', { ids }) }
