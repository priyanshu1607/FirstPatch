// Opt-in only. Uses the local FastAPI service and consumes public GitHub quota.
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dir = resolve('.output/chrome-mv3')
const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'))
assert.deepEqual(manifest.host_permissions, ['http://127.0.0.1/*'])
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  viewport: null,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
})
try {
  const page = context.pages()[0]
  page.setDefaultTimeout(10000)
  await page.goto('chrome://extensions/')
  const id = await page.locator('extensions-item').filter({ hasText: 'FirstPatch' }).getAttribute('id')
  await page.goto('chrome-extension://' + id + '/connect.html')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  const guest = process.argv.includes('--guest')
  if (!guest) {
    await page.locator('#username').fill('octocat')
    await page.getByText('Scan repos').click()
    await page.getByText(/Profile saved/).waitFor({ timeout: 90000 })
    const profile = await page.evaluate(() => JSON.parse(localStorage.profile))
    assert.ok(profile.count > 0 && profile.sampledRepos.length === profile.count)
    console.log('Public profile', profile.count, 'repos, partial:', profile.partial)
    await page.getByLabel('New framework').fill('FastAPI')
    await page.getByRole('button', { name: 'Add framework' }).click()
    await page.getByText(/FastAPI .*Manual/).waitFor()
  }
  async function open() {
    await page.evaluate(() => chrome.action.openPopup())
    await page.waitForFunction(() =>
      chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('h1'),
    )
    await page.waitForTimeout(500)
  }
  async function state() {
    return page.evaluate(() => {
      const w = chrome.extension.getViews({ type: 'popup' })[0]
      if (!w) throw Error('Toolbar closed')
      const d = w.document
      return {
        width: d.body.clientWidth,
        overflow: d.documentElement.scrollWidth > w.innerWidth,
        status: d.querySelector('.status')?.innerText,
        cards: [...d.querySelectorAll('article')].map((a) => ({
          url: a.querySelector('a').href,
          date: a.querySelector('time').dateTime,
          stars: Number(
            a
              .querySelector('.repo')
              .textContent.split('\u2605')
              .pop()
              .replace(/[^0-9]/g, ''),
          ),
          evidence: a.querySelector('.evidence')?.innerText,
          links: [...a.querySelectorAll('.evidence a')].map((x) => x.href),
          message: a.querySelector('[role=status]')?.innerText,
        })),
      }
    })
  }
  async function click(text) {
    await page.evaluate((text) => {
      const d = chrome.extension.getViews({ type: 'popup' })[0].document
      const button = [...d.querySelectorAll('button')].find((el) => el.textContent.trim() === text)
      if (!button || button.disabled) throw Error('Unavailable button ' + text)
      button.click()
    }, text)
    await page.waitForTimeout(120)
  }
  async function select(label, value) {
    await page.evaluate(
      ({ label, value }) => {
        const w = chrome.extension.getViews({ type: 'popup' })[0]
        const el = w.document.querySelector('select[aria-label="' + label + '"]')
        el.value = value
        if (el.value !== value) throw Error(value)
        el.dispatchEvent(new w.Event('change', { bubbles: true }))
      },
      { label, value },
    )
    await page.waitForTimeout(150)
  }
  await open()
  assert.equal((await state()).width, 396)
  if (
    await page.evaluate(
      () =>
        chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('select').value ===
        'Python',
    )
  )
    await click('Search')
  else await select('Language', 'Python')
  await page.waitForFunction(
    () =>
      !chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('form button').disabled,
    null,
    { timeout: 65000 },
  )
  const results = await state()
  console.log('Toolbar', results.width, results.status)
  assert.ok(!results.overflow && results.cards.length >= 2)
  assert.ok(results.cards.every((c, i, a) => !i || a[i - 1].stars >= c.stars))
  await select('Sort by', 'Newest')
  assert.ok((await state()).cards.every((c, i, a) => !i || a[i - 1].date >= c.date))
  await select('Opening window', '7')
  assert.ok(
    (await state()).cards.every(
      (c) => c.date.slice(0, 10) >= new Date(Date.now() - 604800000).toISOString().slice(0, 10),
    ),
  )
  await click('Reset')
  await select('Sort by', 'Best match')
  const first = (await state()).cards[0].url
  await click('Save')
  if (!guest) {
    await click('Check availability')
    await page.waitForFunction(
      () =>
        !chrome.extension
          .getViews({ type: 'popup' })[0]
          .document.querySelector('article')
          .innerText.includes('Checking...'),
      null,
      { timeout: 60000 },
    )
  }
  const checked = (await state()).cards[0]
  if (!guest) {
    console.log('Live availability', checked)
    assert.ok(
      checked.evidence &&
        checked.links.length === 2 &&
        checked.links.every((url) => url.startsWith('https://github.com/')),
    )
  }
  await click('Dismiss')
  assert.ok(!(await state()).cards.some((c) => c.url === first))
  await click('Undo')
  await page.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0].close())
  await page.waitForFunction(() => chrome.extension.getViews({ type: 'popup' }).length === 0)
  await context.setOffline(true)
  await open()
  await click('Saved 1')
  const saved = (await state()).cards[0]
  assert.equal(saved.url, first)
  assert.equal(saved.evidence, checked.evidence)
  await context.setOffline(false)
  const [issuePage] = await Promise.all([
    context.waitForEvent('page', { timeout: 10000 }),
    page.evaluate(() =>
      chrome.extension.getViews({ type: 'popup' })[0].document.querySelector('article a').click(),
    ),
  ])
  await issuePage.waitForURL(first, { waitUntil: 'commit', timeout: 20000 })
  assert.equal(issuePage.url(), first)
  console.log('Saved issue retained', saved.url)
} finally {
  await context.close()
}
