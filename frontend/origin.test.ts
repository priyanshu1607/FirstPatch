import { expect, test } from 'vitest'
import { originFor } from './origin'
test('only localhost or a single HTTPS origin', () => {
  expect(originFor()).toBe('http://127.0.0.1:3000')
  expect(originFor('https://api.example.org')).toBe('https://api.example.org')
  for (const url of [
    'http://api.example.org',
    'https://api.example.org/path',
    'https://user@api.example.org',
  ])
    expect(() => originFor(url)).toThrow()
})
