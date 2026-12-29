export type Issue = {
  labels?: string[]
  title: string
  url: string
  stars: number
  createdAt: string
  comments: number
}
export type Evidence = {
  state: string
  assigned: boolean
  checkedAt: string
  linkedPrStatus: 'open' | 'none' | 'unknown'
  guideUrl: string
  evidenceUrl: string
}
export type Bucket = 'saved' | 'dismissed'
export type Lists = Record<string, { issue: Issue; bucket: Bucket; check?: Evidence }>
export const storageKey = 'firstpatch.lists.v1'
export const keyOf = (i: Issue) => i.url.toLowerCase()
export function validIssue(i: Issue) {
  return (
    !!i &&
    typeof i.title === 'string' &&
    typeof i.url === 'string' &&
    /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(i.url) &&
    Number.isFinite(Date.parse(i.createdAt)) &&
    Number.isFinite(i.stars) &&
    Number.isFinite(i.comments)
  )
}
export function loadLists(raw: string | null): Lists {
  try {
    const data = JSON.parse(raw ?? 'null')
    if (data?.version !== 1) return {}
    const lists: Lists = {}
    for (const entry of Object.values(data.items) as Lists[string][]) {
      if (!validIssue(entry?.issue) || !['saved', 'dismissed'].includes(entry.bucket)) continue
      const e = entry.check
      if (
        e &&
        (!Number.isFinite(Date.parse(e.checkedAt)) ||
          !['open', 'closed'].includes(e.state) ||
          ![e.guideUrl, e.evidenceUrl].every(
            (url) => typeof url === 'string' && url.startsWith('https://github.com/'),
          ))
      )
        delete entry.check
      lists[keyOf(entry.issue)] = entry
    }
    return lists
  } catch {
    return {}
  }
}
export function change(lists: Lists, issue: Issue, bucket: Bucket | null, check?: Evidence): Lists {
  const next = { ...lists }
  const key = keyOf(issue)
  if (bucket) {
    const { url, title, stars, createdAt, comments } = issue
    next[key] = {
      bucket,
      issue: { url, title, stars, createdAt, comments },
      check: check ?? lists[key]?.check,
    }
  } else delete next[key]
  return next
}
