// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'

const request = vi.fn()
const issue = { title: 'Improve docs', url: 'https://github.com/org/repo/issues/42' }
const button = () => document.querySelector('button')!
const status = () => document.querySelector('[role=status]')!.textContent
const submit = async () => {
  await act(async () => { button().click() })
}

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', request)
  document.body.innerHTML = '<div id="root"></div>'
  await act(async () => { await import('./entrypoints/popup/main') })
})
afterEach(() => { request.mockReset() })

test.each(['C++', 'C#', 'TypeScript'])('encodes %s and renders a safe external link', async language => {
  document.querySelector('select')!.value = language
  request.mockResolvedValue({ ok: true, json: async () => [issue] })
  await submit()
  expect(request).toHaveBeenCalledWith('http://127.0.0.1:3000/issues?language=' + encodeURIComponent(language))
  const link = document.querySelector<HTMLAnchorElement>('a[href^=https]')!
  expect(link.href).toBe(issue.url)
  expect(link.textContent).toContain('org/repo')
  expect(link.textContent).toContain(issue.title)
  expect(link.rel).toContain('noopener')
  expect(link.target).toBe('_blank')
  expect(status()).toBe('')
})

test('clears previous results during a pending search and shows the empty state', async () => {
  request.mockResolvedValueOnce({ ok: true, json: async () => [issue] })
  await submit()
  expect(document.querySelector<HTMLAnchorElement>('a[href^=https]')).toBeTruthy()
  let resolve!: (response: unknown) => void
  request.mockReturnValueOnce(new Promise(done => { resolve = done }))
  await submit()
  expect(document.querySelector<HTMLAnchorElement>('a[href^=https]')).toBeNull()
  expect(button().disabled).toBe(true)
  expect(status()).toContain('Searching')
  await act(async () => { resolve({ ok: true, json: async () => [] }) })
  expect(status()).toContain('No matches')
  expect(button().disabled).toBe(false)
})

test.each(['network', 'http'])('handles %s failure and permits retry', async kind => {
  if (kind === 'network') request.mockRejectedValueOnce(new Error('offline'))
  else request.mockResolvedValueOnce({ ok: false })
  await submit()
  expect(status()).toContain('Search failed')
  expect(button().disabled).toBe(false)
  request.mockResolvedValueOnce({ ok: true, json: async () => [issue] })
  await submit()
  expect(status()).toBe('')
})

test.each([
  [0, 0, 'just now', '0 comments'],
  [5, 1, '5 minutes ago', '1 comment'],
  [60, 2, '1 hour ago', '2 comments'],
  [2880, 5, '2 days ago', '5 comments']
] as const)('shows age at %i minutes and comment count', async (minutes, comments, age, count) => {
  const createdAt = new Date(Date.now() - minutes * 60000).toISOString()
  request.mockResolvedValue({ok:true, json:async()=>[{...issue, createdAt, comments}]})
  await submit()
  const link = document.querySelector('a[href^=https]')!
  expect(link.textContent).toContain('Opened ' + age)
  expect(link.textContent).toContain(count)
  expect(link.querySelector('time')?.dateTime).toBe(createdAt)
})
