export interface PublicBusyInterval
{
  startAt: string
  endAt: string
}

export interface PublicArtistAvailability
{
  artistId: string
  checked: boolean
  busy: PublicBusyInterval[]
}

export interface PublicAvailabilitySnapshot
{
  date: string
  checkedAt: string
  artists: PublicArtistAvailability[]
}

export interface MakeupScheduleOptions
{
  windowStartTime: string
  bufferMinutes: number
}

export interface MakeupScheduleAssignment
{
  artistId: string
  serviceId: string
  people: number
  startAt: string
  endAt: string
  durationMinutes: number
  slotMinutes: number
}

export interface MakeupScheduleDraft
{
  status: 'draft' | 'needs_information' | 'no_solution'
  message: string
  assignments: MakeupScheduleAssignment[]
  unassignedPeople: number
  confirmations: string[]
  assumptions: string[]
  checkedAt?: string
}
