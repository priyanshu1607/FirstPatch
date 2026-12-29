import { expect, test } from 'vitest'
import { effective, blank, settingsKey } from './skills'
import { rank, defaults, reasons } from './rank'
const profile = {
  login: 'DEV',
  sampledRepos: ['a', 'empty'],
  languages: [],
  frameworks: [{ name: 'React', repos: ['a'] }],
  count: 2,
  partial: true,
}
test('overrides are per user and exclude empty projects', () => {
  expect(settingsKey('dev')).toBe(settingsKey('DEV'))
  expect(settingsKey('dev')).not.toBe(settingsKey('another'))
  const prefs = { ...blank, excluded: ['empty', 'a'], added: { languages: ['Go'], frameworks: ['Vue'] } }
  const updated = effective(profile, prefs)
  expect(updated.count).toBe(0)
  expect(updated.frameworks.map((s) => s.name)).toEqual(['Vue'])
  expect(updated.languages[0]?.manual).toBe(true)
  expect(
    effective(profile, { ...blank, removed: { languages: [], frameworks: ['react'] } }).frameworks,
  ).toEqual([])
})
test('opt-in promotion explains whole names and deduplicates evidence', () => {
  const first = {
    title: 'reactive NextXjs',
    url: 'a',
    createdAt: new Date().toISOString(),
    stars: 70000,
    comments: 0,
  }
  const second = { ...first, url: 'b', title: 'Fix Next.js', stars: 4000, labels: ['react', 'React'] }
  const skills = ['React', 'React.js', 'Next.js']
  expect(reasons(first, skills)).toEqual([])
  expect(reasons(second, skills)).toHaveLength(2)
  const best = { ...defaults, sort: 'Best match' }
  expect(rank([first, second], defaults, {}, Date.now(), skills)[0]).toBe(first)
  expect(rank([first, second], best, {}, Date.now(), skills)[0]).toBe(second)
  expect(rank([first, second], best, {}, Date.now(), [])[0]).toBe(first)
})
