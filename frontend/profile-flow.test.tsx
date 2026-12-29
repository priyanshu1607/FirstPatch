// @vitest-environment jsdom
import { act } from 'react'
import { expect, test, vi } from 'vitest'

test('scan, reopen popup and search with the detected language', async () => {
  const profile = {
    login: 'dev',
    count: 2,
    partial: false,
    languages: [{ name: 'Ruby', repos: ['api', 'web'] }],
    frameworks: [{ name: 'FastAPI', repos: ['api'] }],
  }
  const issue = {
    title: 'Issue 1',
    url: 'https://github.com/org/r0/issues/1',
    stars: 500,
    createdAt: new Date().toISOString(),
    comments: 1,
  }
  const request = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => profile })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ items: [issue], fetchedAt: issue.createdAt }),
    })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', request)
  try {
    document.body.innerHTML = '<div id="root"></div>'
    await act(async () => {
      await import('./entrypoints/connect/main')
    })
    document.querySelector('input')!.value = 'dev'
    await act(async () => {
      document.querySelector<HTMLButtonElement>('form button')!.click()
    })
    expect(JSON.parse(request.mock.calls[0]![1].body)).toEqual({ username: 'dev' })
    document.body.innerHTML = '<div id="root"></div>'
    await act(async () => {
      await import('./entrypoints/popup/main')
    })
    expect(document.body.textContent).toContain('FastAPI')
    expect(document.querySelector('select')!.value).toBe('Ruby')
    await act(async () => {
      document.querySelector<HTMLButtonElement>('form button')!.click()
    })
    expect(request.mock.calls[1]![0]).toBe('http://127.0.0.1:3000/candidates?language=Ruby')
    const card = document.querySelector<HTMLAnchorElement>('a[href^=https]')!
    expect(card.href).toBe(issue.url)
    expect(card.textContent).toContain('500')
    expect(card.textContent).toContain('1 comment')
    expect(card.querySelector('time')!.dateTime).toBe(issue.createdAt)
    await act(async () => {
      document.querySelector<HTMLButtonElement>('.profile button')!.click()
    })
    expect(document.querySelector('select')!.value).toBe('Ruby')
    expect(document.querySelector('article')?.textContent).toContain(issue.title)
  } finally {
    localStorage.clear()
    vi.unstubAllGlobals()
  }
})
