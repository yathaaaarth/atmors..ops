// CSRF defence for cookie-authenticated JSON APIs.             Tags: SEC-CSRF
// A mutating request is accepted only if the browser says it is same-origin.
// (Auth cookies are also SameSite=Lax and the API only accepts JSON bodies,
// which cross-site HTML forms cannot send.)
export function isSameOrigin(origin: string | null, secFetchSite: string | null, appUrl: string): boolean {
  if (secFetchSite && !['same-origin', 'none'].includes(secFetchSite)) return false
  if (!origin) return secFetchSite === 'same-origin'
  try {
    return new URL(origin).origin === new URL(appUrl).origin
  } catch {
    return false
  }
}
