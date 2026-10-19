declare global { namespace Express { interface Request { requestId: string; auth?: { subject: string; kind: 'user'; role: 'CONSUMER' | 'PUBLISHER' | 'ADMIN'; phoneBound: boolean } } } }
export {}
