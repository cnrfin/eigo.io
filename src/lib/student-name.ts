/**
 * A person's name, chosen the same way everywhere: the display name they set on
 * eigo, else the name from their login (Google, LINE), else the start of their
 * email. Never the start of an address that isn't really theirs.
 */

/** Addresses that aren't the person's: Apple's Hide My Email relay and LINE's placeholder. */
export function isPlaceholderEmail(email?: string | null): boolean {
  return !email || /@privaterelay\.appleid\.com$/i.test(email) || email.endsWith('@line.eigo.io')
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** '' when there's no real name to use. */
export function pickName({ profileName, meta, email }: {
  profileName?: string | null
  /** the login's user_metadata */
  meta?: Record<string, unknown> | null
  email?: string | null
}): string {
  return text(profileName) || text(meta?.full_name) || text(meta?.name) || (isPlaceholderEmail(email) ? '' : email!.split('@')[0])
}

/**
 * A Whereby room link with this name on it, or with none (Whereby then asks).
 * The name in the link beats the one the iOS app passes to the room, so it has
 * to be right.
 */
export function roomUrlWithName(roomUrl: string, name: string): string {
  let url: URL
  try {
    url = new URL(roomUrl)
  } catch {
    return roomUrl
  }
  url.searchParams.delete('displayName')
  if (!name) return url.toString()
  return `${url.toString()}${url.search ? '&' : '?'}displayName=${encodeURIComponent(name)}`
}

/**
 * A saved lesson's room link with the student's current name. Links are saved
 * when the lesson is booked, so the name in them can be out of date, or the
 * random start of a hidden Apple address (how they were made before Dec 2026).
 */
export function currentRoomUrl(roomUrl: string | null, profileName: string | null | undefined, email: string | null | undefined): string | null {
  if (!roomUrl) return roomUrl
  const name = text(profileName)
  if (name) return roomUrlWithName(roomUrl, name)
  if (!email || !isPlaceholderEmail(email)) return roomUrl
  try {
    const inLink = new URL(roomUrl).searchParams.get('displayName')
    return inLink === email.split('@')[0] ? roomUrlWithName(roomUrl, '') : roomUrl
  } catch {
    return roomUrl
  }
}
