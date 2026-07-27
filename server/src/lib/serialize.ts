type LeanEntity = Record<string, unknown> & { _id?: unknown }

function asEntity(value: unknown): LeanEntity {
  if (!value || typeof value !== 'object') return {}
  return value as LeanEntity
}

function iso(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value
}

export function serialize(value: unknown): Record<string, unknown> {
  const entity = asEntity(value)
  const result: Record<string, unknown> = { ...entity, id: String(entity._id ?? '') }
  delete result._id
  delete result.__v
  for (const key of ['createdTime', 'updatedTime', 'reviewedAt', 'handledAt', 'deletedAt', 'lastLoginAt']) {
    if (key in result) result[key] = iso(result[key])
  }
  return result
}

function reference(value: unknown): { id: string; data?: Record<string, unknown> } {
  if (value && typeof value === 'object' && '_id' in value) {
    const data = serialize(value)
    return { id: String(data.id), data }
  }
  return { id: String(value ?? '') }
}

export function serializeArtwork(entity: unknown): Record<string, unknown> {
  const result = serialize(entity)
  const artist = reference(result.artistId)
  result.artistId = artist.id
  if (artist.data) result.artist = artist.data
  return result
}

export function serializeCertification(entity: unknown): Record<string, unknown> {
  const result = serialize(entity)
  const applicant = reference(result.userId)
  result.userId = applicant.id
  if (applicant.data) result.applicant = applicant.data
  return result
}

export function serializeReport(entity: unknown): Record<string, unknown> {
  const result = serialize(entity)
  const reporter = reference(result.reportUser)
  result.reportUser = reporter.id
  if (reporter.data) result.reporter = reporter.data
  return result
}

export function serializeComment(entity: unknown): Record<string, unknown> {
  const result = serialize(entity)
  const author = reference(result.userId)
  result.userId = author.id
  if (author.data) result.author = author.data
  return result
}
