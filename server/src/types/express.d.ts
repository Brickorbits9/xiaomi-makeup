declare global {
  namespace Express {
    interface Request {
      requestId: string
      auth?: {
        subject: string
        kind: 'user' | 'admin'
        role?: 'CONSUMER' | 'ARTIST' | 'ADMIN'
      }
    }
  }
}

export {}
