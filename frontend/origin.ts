export function originFor(value?: string) {
  const local = 'http://127.0.0.1:3000'
  if (!value || value === local) return local
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.origin !== value)
    throw Error('WXT_API_ORIGIN must be a bare HTTPS origin without a trailing slash.')
  return url.origin
}
