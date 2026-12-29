import { keyOf, type Issue, type Lists } from './shortlist'
export const defaults = { sort: 'Popular', days: 30, min: '', max: '', unique: false }
export function rank(
  items: Issue[],
  filters: typeof defaults,
  lists: Lists,
  now = Date.now(),
  skills: string[] = [],
) {
  const cutoff = Math.floor(now / 86400000) * 86400000 - filters.days * 86400000
  const seen = new Set<string>()
  return items
    .filter(
      (i) =>
        lists[keyOf(i)]?.bucket !== 'dismissed' &&
        Date.parse(i.createdAt) >= cutoff &&
        i.stars >= Number(filters.min) &&
        (!filters.max || i.comments <= Number(filters.max)),
    )
    .sort((a, b) => {
      if (filters.sort === 'Best match') {
        const delta = reasons(b, skills).length - reasons(a, skills).length
        if (delta) return delta
      }
      const recent = Date.parse(b.createdAt) - Date.parse(a.createdAt)
      const popular = b.stars - a.stars
      return (
        (filters.sort === 'Newest' ? recent || popular : popular || recent) || a.url.localeCompare(b.url)
      )
    })
    .filter((i) => {
      const key = filters.unique ? keyOf(i).split('/issues/')[0]! : keyOf(i)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 10)
}

const aliases = [
  ['react', 'react.js', 'reactjs'],
  ['next.js', 'nextjs'],
  ['vue', 'vue.js', 'vuejs'],
  ['nestjs', 'nest.js'],
]
export function reasons(issue: Issue, skills: string[]) {
  const found = new Map<string, string>()
  for (const skill of skills) {
    const name = skill.trim().toLowerCase()
    if (!name) continue
    const names = aliases.find((a) => a.includes(name)) ?? [name]
    const label = issue.labels?.find((l) => names.includes(l.toLowerCase().trim()))
    const title = names.some((n) => {
      const text = issue.title.toLowerCase()
      let start = text.indexOf(n)
      while (start !== -1) {
        if (!/[a-z0-9_]/.test(text[start - 1] ?? '') && !/[a-z0-9_]/.test(text[start + n.length] ?? ''))
          return true
        start = text.indexOf(n, start + 1)
      }
      return false
    })
    if (label || title) found.set(names[0]!, skill + (label ? ' (label ' + label + ')' : ' (title)'))
  }
  return [...found.values()]
}
