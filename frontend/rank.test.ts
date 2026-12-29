import { test, expect } from 'vitest'
import { rank, defaults } from './rank'
import { change, loadLists } from './shortlist'

const now = Date.UTC(2026, 11, 27)
const issues = Array.from({ length: 12 }, (_, i) => ({
  url: 'https://github.com/o/r' + Math.floor(i / 2) + '/issues/' + (i + 1),
  stars: 100 - i,
  comments: i,
  createdAt: new Date(now - (11 - i) * 86400000).toISOString(),
  title: 'Task',
}))
test('backfill and diversity before limiting', () => {
  const lists = change({}, issues[0]!, 'dismissed')
  expect(rank([...issues, issues[1]!], defaults, lists, now)).toEqual(issues.slice(1, 11))
  expect(rank(issues, { ...defaults, unique: true }, lists, now)).toHaveLength(6)
  expect(rank(issues, { ...defaults, sort: 'Newest', days: 7 }, {}, now)).toEqual(
    issues.slice(4).reverse(),
  )
  expect(rank(issues, { ...defaults, max: '0', min: '100' }, {}, now)).toEqual([issues[0]])
})
test('exclusive states, stable saves and invalid storage', () => {
  const issue = issues[0]!
  const saved = change({}, issue, 'saved')
  expect(change(saved, issue, 'saved')).toEqual(saved)
  expect(change(change(saved, issue, 'dismissed'), issue, 'saved')).toEqual(saved)
  expect(loadLists('bad')).toEqual({})
  expect(loadLists('{"version":1,"items":{"bad":null}}')).toEqual({})
})
