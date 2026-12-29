export type Skill = { name: string; repos: string[]; manual?: boolean }
export type Profile = {
  login: string
  count: number
  partial: boolean
  sampledRepos?: string[]
  languages: Skill[]
  frameworks: Skill[]
}
type Group = 'languages' | 'frameworks'
export type Preferences = {
  excluded: string[]
  added: Record<Group, string[]>
  removed: Record<Group, string[]>
}
export const blank: Preferences = {
  excluded: [],
  added: { languages: [], frameworks: [] },
  removed: { languages: [], frameworks: [] },
}
export const settingsKey = (login: string) => 'firstpatch.skills.' + login.toLowerCase()
export function preferences(login: string): Preferences {
  try {
    const p = JSON.parse(localStorage.getItem(settingsKey(login)) ?? 'null')
    if (
      [
        p.excluded,
        p.added.languages,
        p.added.frameworks,
        p.removed.languages,
        p.removed.frameworks,
      ].every((a) => Array.isArray(a) && a.every((x) => typeof x === 'string'))
    )
      return p
  } catch {}
  return blank
}
export function effective(profile: Profile, p: Preferences) {
  const include = (r: string) => !p.excluded.includes(r)
  function group(key: Group): Skill[] {
    const skills = new Map<string, Skill>()
    for (const s of profile[key]) {
      const repos = [...new Set(s.repos.filter(include))]
      if (repos.length && !p.removed[key].includes(s.name.toLowerCase()))
        skills.set(s.name.toLowerCase(), { name: s.name, repos })
    }
    for (const name of p.added[key]) skills.set(name.toLowerCase(), { name, repos: [], manual: true })
    return [...skills.values()].sort(
      (a, b) => Number(!!b.manual) - Number(!!a.manual) || b.repos.length - a.repos.length,
    )
  }
  return {
    ...profile,
    count: profile.sampledRepos?.filter(include).length ?? profile.count,
    languages: group('languages'),
    frameworks: group('frameworks'),
  }
}
