import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const dir = resolve('.output/chrome-mv3')
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  viewport: null,
  args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
})
try {
  const page = context.pages()[0]
  page.setDefaultTimeout(7000)
  await page.goto('chrome://extensions/')
  const id = await page.locator('extensions-item').filter({ hasText: 'FirstPatch' }).getAttribute('id')
  const origin = 'chrome-extension://' + id + '/'
  const issue = {
    url: 'https://github.com/org/web/issues/1',
    stars: 70000,
    title: 'Improve forms',
    comments: 0,
    createdAt: new Date().toISOString(),
    labels: [],
  }
  const fixture = {
    items: [
      issue,
      { ...issue, url: issue.url + '1', stars: 4000, title: 'Fix React forms', labels: ['react'] },
    ],
    fetchedAt: issue.createdAt,
  }
  const profile = {
    login: 'Dev',
    sampledRepos: ['web', 'other'],
    languages: [{ name: 'TypeScript', repos: ['web'] }],
    frameworks: [{ name: 'React', repos: ['web'] }],
    count: 2,
    partial: false,
  }
  let requests = 0
  await context.route('http://127.0.0.1:3000/**', (route) => {
    requests++
    return route.fulfill({ json: route.request().url().endsWith('/profile') ? profile : fixture })
  })
  await page.goto(origin + 'connect.html')
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  // Simulate upgrading a pre-editor username scan.
  await page.evaluate(() =>
    localStorage.setItem(
      'profile',
      JSON.stringify({
        login: 'legacy',
        count: 1,
        languages: [{ name: 'Go', repos: ['demo'] }],
        frameworks: [],
      }),
    ),
  )
  await page.goto(origin + 'popup.html')
  assert.equal(await page.getByLabel('Language').inputValue(), 'Go')
  await page.goto(origin + 'connect.html')
  assert.equal(await page.getByText(/sign in/i).count(), 0)
  await page.locator('#username').fill('Dev')
  await page.getByText('Scan repos').click()
  await page.getByText('Included projects', { exact: false }).waitFor()
  await page.getByLabel('New framework').fill('Vue')
  await page.getByRole('button', { name: 'Add framework' }).click()
  await page.getByText('Included projects', { exact: false }).click()
  await page.getByLabel('other', { exact: true }).uncheck()
  await page.getByText('Scan repos').click()
  await page.getByText('Included projects (1)').waitFor()
  await page.getByText(/Vue .*Manual/).waitFor()
  await page.evaluate(() => chrome.action.openPopup())
  await page.waitForFunction(() =>
    chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('h1'),
  )
  await page.waitForTimeout(500)
  const width = await page.evaluate(
    () => chrome.extension.getViews({ type: 'popup' })[0].document.body.clientWidth,
  )
  assert.ok(width >= 380, 'Toolbar collapsed to ' + width)
  await page.goto(origin + 'popup.html')
  await page.getByText('Search', { exact: true }).click()
  const top = page.locator('article').first()
  await top.waitFor()
  assert.match(await top.innerText(), /Improve forms/)
  await page.getByLabel('Sort by').selectOption('Best match')
  assert.match(await top.innerText(), /Matches React/)
  await top.getByText('Save', { exact: true }).click()
  assert.equal(requests, 3)
  await page.reload()
  await page.getByText('Saved 1').click()
  await top.waitFor()
  assert.match(await top.innerText(), /Fix React forms/)
  await page.locator('summary').first().click()
  await page.getByText('Clear profile').click()
  assert.equal(await page.evaluate(() => localStorage.getItem('firstpatch.skills.dev')), null)
  assert.equal(requests, 3)
  console.log('Passed scan, edit, rescan, toolbar, Popular, Best match, offline saved list and deletion')
} finally {
  await context.close()
}
