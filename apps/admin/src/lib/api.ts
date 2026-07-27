import axios from 'axios'
import { adminSession } from './auth'

interface Success<T> { success: true; data: T; requestId: string }

export const http = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '/api', timeout: 15_000 })

http.interceptors.request.use((config) => {
  if (adminSession.token) config.headers.Authorization = `Bearer ${adminSession.token}`
  return config
})

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !String(error.config?.url).includes('/admin/auth/login')) {
      adminSession.clear()
      window.location.assign('/admin/login')
    }
    const message = error.response?.data?.error?.message
    if (message) error.message = message
    return Promise.reject(error)
  },
)

export async function api<T>(config: Parameters<typeof http.request>[0]): Promise<T> {
  const response = await http.request<Success<T>>(config)
  return response.data.data
}
