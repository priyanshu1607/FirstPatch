// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'

const request = vi.fn()
const issue = {
  createdAt: new Date().toISOString(),
  stars: 10,
  comments: 0,
  title: 'Improve docs',
  url: 'https://github.com/org/repo/issues/42',
}
const snapshot = (items: unknown[]) => ({ items, fetchedAt: new Date().toISOString() })
const button = () => document.querySelector<HTMLButtonElement>('form button')!
const status = () => document.querySelector('[role=status]')!.textContent
const submit = async () => {
  await act(async () => {
    button().click()
  })
}

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', request)
  document.body.innerHTML = '<div id="root"></div>'
  await act(async () => {
    await import('./entrypoints/popup/main')
  })
})
afterEach(() => {
  request.mockReset()
})

test('shows placeholders only while waiting for the first results', async () => {
  const tabs = document.querySelectorAll<HTMLButtonElement>('nav button')
  for (const index of [1, 2, 0]) {
    await act(async () => tabs[index]!.click())
    expect(document.querySelector('.empty-state')).toBeTruthy()
  }
  let finish!: (value: unknown) => void
  request.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  await submit()
  expect(document.querySelector('.skeleton[aria-hidden=true]')).toBeTruthy()
  expect(document.querySelector('.empty-state')).toBeNull()
  await act(async () => {
    finish({ ok: true, json: async () => snapshot([]) })
  })
  expect(document.querySelector('.skeleton')).toBeNull()
  expect(status()).toContain('No matches')
})

test.each(['C++', 'C#', 'TypeScript'])(
  'encodes %s and renders a safe external link',
  async (language) => {
    document.querySelector('select')!.value = language
    request.mockResolvedValue({ ok: true, json: async () => snapshot([issue]) })
    await submit()
    expect(request).toHaveBeenCalledWith(
      'http://127.0.0.1:3000/candidates?language=' + encodeURIComponent(language),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    const link = document.querySelector<HTMLAnchorElement>('a[href^=https]')!
    expect(link.href).toBe(issue.url)
    expect(link.textContent).toContain('org/repo')
    expect(link.textContent).toContain(issue.title)
    expect(link.rel).toContain('noopener')
    expect(link.target).toBe('_blank')
    expect(status()).toContain('1 shown')
  },
)

test('keeps previous results during a pending search and shows the empty state', async () => {
  request.mockResolvedValueOnce({ ok: true, json: async () => snapshot([issue]) })
  await submit()
  expect(document.querySelector<HTMLAnchorElement>('a[href^=https]')).toBeTruthy()
  let resolve!: (response: unknown) => void
  request.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    }),
  )
  await submit()
  expect(document.querySelector<HTMLAnchorElement>('a[href^=https]')).toBeTruthy()
  expect(button().disabled).toBe(true)
  expect(document.querySelector('.skeleton')).toBeNull()
  expect(status()).toContain('Searching')
  await act(async () => {
    resolve({ ok: true, json: async () => snapshot([]) })
  })
  expect(status()).toContain('No matches')
  expect(button().disabled).toBe(false)
})

test.each(['network', 'http'])('handles %s failure and permits retry', async (kind) => {
  if (kind === 'network') request.mockRejectedValueOnce(new Error('offline'))
  else request.mockResolvedValueOnce({ ok: false })
  await submit()
  expect(status()).toContain(kind === 'network' ? 'offline' : 'Service unavailable')
  expect(button().disabled).toBe(false)
  request.mockResolvedValueOnce({ ok: true, json: async () => snapshot([issue]) })
  await submit()
  expect(status()).toContain('1 shown')
})

test.each([
  [0, 0, 'just now', '0 comments'],
  [5, 1, '5 minutes ago', '1 comment'],
  [60, 2, '1 hour ago', '2 comments'],
  [2880, 5, '2 days ago', '5 comments'],
] as const)('shows age at %i minutes and comment count', async (minutes, comments, age, count) => {
  const createdAt = new Date(Date.now() - minutes * 60000).toISOString()
  request.mockResolvedValue({
    ok: true,
    json: async () => snapshot([{ ...issue, createdAt, comments }]),
  })
  await submit()
  const link = document.querySelector('a[href^=https]')!
  expect(link.textContent).toContain('Opened ' + age)
  expect(link.textContent).toContain(count)
  expect(link.querySelector('time')?.dateTime).toBe(createdAt)
})

const click = async (text: string) => {
  const el = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text)
  expect(el).toBeTruthy()
  await act(async () => {
    el!.click()
  })
}

test('saving and checking survives dismiss, undo and offline reopening', async () => {
  const checkedAt = new Date().toISOString()
  request.mockResolvedValueOnce({ ok: true, json: async () => snapshot([issue]) })
  await submit()
  await click('Save')
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      checkedAt,
      state: 'closed',
      assigned: true,
      linkedPrStatus: 'none',
      evidenceUrl: issue.url,
      guideUrl: 'https://github.com/org/repo',
    }),
  })
  await click('Check availability')
  expect(request.mock.calls[1]![0]).toContain('/availability?owner=org&repo=repo&number=42')
  await click('Dismiss')
  expect(document.querySelector('article')).toBeNull()
  await click('Undo')
  await click('Saved 1')
  expect(document.querySelector('article')?.textContent).toContain('Closed')
  const lists = JSON.parse(localStorage.getItem('firstpatch.lists.v1')!)
  expect(lists.items[issue.url].check.checkedAt).toBe(checkedAt)
  expect(request).toHaveBeenCalledTimes(2)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await click('Clear lists')
  confirm.mockRestore()
  expect(localStorage.getItem('firstpatch.lists.v1')).toBeNull()
  await click('Discover')
})

test('keeps items when local storage is full', async () => {
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('quota')
  })
  await click('Save')
  full.mockRestore()
  expect(document.querySelector('[role=alert]')?.textContent).toContain('Storage unavailable')
  await click('Saved 1')
  expect(document.querySelector('article')).toBeTruthy()
  await click('Unsave')
  await click('Discover')
})

test('partial quota deadline stays tied to fetch time across renders', async () => {
  const fetchedAt = new Date(Date.now() - 30000).toISOString()
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      items: [issue],
      partial: true,
      fetchedAt,
      coverageLimited: true,
      rateLimited: true,
      retryAfterSeconds: 60,
    }),
  })
  document.querySelector('select')!.value = 'Java'
  await submit()
  const label = new Date(Date.parse(fetchedAt) + 60000).toLocaleTimeString()
  expect(status()).toContain('Retry after ' + label)
  await click('Reset')
  expect(status()).toContain('Retry after ' + label)
})

test('late query cannot replace newer language results', async () => {
  let resolve!: (r: unknown) => void
  request.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done
    }),
  )
  await submit()
  const select = document.querySelector('select')!
  request.mockResolvedValueOnce({
    ok: true,
    json: async () => snapshot([{ ...issue, title: 'Latest' }]),
  })
  await act(async () => {
    select.value = 'Python'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {
    resolve({ ok: true, json: async () => snapshot([issue]) })
  })
  expect(document.querySelector('article')?.textContent).toContain('Latest')
})
