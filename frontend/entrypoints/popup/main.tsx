import { api } from '../../api'
import { effective, preferences, settingsKey, type Profile } from '../../skills'
import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { defaults, rank, reasons } from '../../rank'
import {
  change,
  keyOf,
  loadLists,
  storageKey,
  validIssue,
  type Bucket,
  type Evidence,
  type Issue,
  type Lists,
} from '../../shortlist'
import { Card } from './Card'
import './style.css'
import './popup.css'

type Snapshot = {
  items: Issue[]
  fetchedAt: string
  stale?: boolean
  partial: boolean
  coverageLimited: boolean
  rateLimited?: boolean
  retryAfterSeconds?: number
}

function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function profileData(): Profile | null {
  try {
    const p = JSON.parse(read('profile') ?? 'null')
    return p &&
      [p.languages, p.frameworks].every(
        (s) => Array.isArray(s) && s.every((x) => typeof x?.name === 'string' && Array.isArray(x.repos)),
      )
      ? effective(p, preferences(p.login))
      : null
  } catch {
    return null
  }
}
function quota(seconds?: number, base = Date.now()) {
  return (
    'GitHub rate limit reached.' +
    (seconds != null ? ' Retry after ' + new Date(base + seconds * 1000).toLocaleTimeString() + '.' : '')
  )
}
async function get(path: string, signal?: AbortSignal) {
  const result = await fetch(api + path, { signal })
  if (result.status === 429) {
    const delay = result.headers.get('Retry-After')
    const message = quota(delay ? Number(delay) : undefined)
    throw Error(
      result.headers.get('X-FirstPatch-Limit') ? message.replace('GitHub', 'FirstPatch') : message,
    )
  }
  if (result.status === 404) throw Error('Issue unavailable or no longer public.')
  if (!result.ok) throw Error('Service unavailable. Please retry.')
  return result.json()
}
function failure(e: unknown) {
  if (!navigator.onLine) return 'Offline. Reconnect to retry.'
  return e instanceof TypeError ? 'Cannot reach FirstPatch. Check the local API.' : (e as Error).message
}

function Popup() {
  const [profile, setProfile] = useState(profileData)
  const languages = [
    ...new Set([
      ...(profile?.languages.map((s) => s.name).filter((n) => /^[a-zA-Z0-9+#.-]{1,32}$/.test(n)) ?? []),
      'TypeScript',
      'Python',
      'JavaScript',
      'Go',
      'Java',
      'Rust',
      'C++',
      'C#',
    ]),
  ]
  const [language, setLanguage] = useState(languages[0]!)
  // Keep a profile-only language selected while its results are still on screen.
  if (!languages.includes(language)) languages.push(language)
  const [tab, setTab] = useState<Bucket | 'discover'>('discover')
  const [filters, setFilters] = useState(defaults)
  const [lists, setLists] = useState(() => loadLists(read(storageKey)))
  const current = useRef(lists)
  const [undo, setUndo] = useState<Lists | null>(null)
  const [storageError, setStorageError] = useState('')
  const [checks, setChecks] = useState<Record<string, Evidence>>({})
  const [messages, setMessages] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, Snapshot>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const snapshot = results[language]
  const entries = Object.values(lists)
  const skills = profile?.frameworks.map((s) => s.name) ?? []
  const best = tab === 'discover' && filters.sort === 'Best match'
  const cards =
    tab === 'discover'
      ? rank(snapshot?.items ?? [], filters, lists, Date.now(), skills)
      : entries
          .filter((e) => e.bucket === tab)
          .map((e) => e.issue)
          .reverse()

  function persist(next: Lists, remember = true) {
    if (remember) setUndo(current.current)
    current.current = next
    setLists(next)
    try {
      if (Object.keys(next).length)
        localStorage.setItem(storageKey, JSON.stringify({ version: 1, items: next }))
      else localStorage.removeItem(storageKey)
      setStorageError('')
    } catch {
      setStorageError('Storage unavailable. Changes only last until this popup closes.')
    }
  }
  async function check(issue: Issue) {
    const k = keyOf(issue)
    const [, , , owner, repo, , number] = issue.url.split('/')
    const message = (text: string) => setMessages((prev) => ({ ...prev, [k]: text }))
    message('Checking...')
    try {
      const data: Evidence = await get(
        'availability?' + new URLSearchParams({ owner: owner!, repo: repo!, number: number! }),
      )
      setChecks((prev) => ({ ...prev, [k]: data }))
      const item = current.current[k]
      if (item) persist(change(current.current, item.issue, item.bucket, data), false)
      message('')
    } catch (e) {
      message(failure(e))
    }
  }
  async function search(value: string) {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setLanguage(value)
    setBusy(true)
    setError('')
    try {
      const data: Snapshot = await get(
        'candidates?' + new URLSearchParams({ language: value }),
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (!Array.isArray(data.items) || !data.items.every(validIssue))
        throw Error('Unexpected search response.')
      if (data.partial && results[value] && !results[value].partial) {
        setError(
          'Refresh incomplete. Showing previous results. ' +
            (data.rateLimited ? quota(data.retryAfterSeconds, Date.parse(data.fetchedAt)) : ''),
        )
      } else setResults((prev) => ({ ...prev, [value]: data }))
    } catch (e) {
      if (!controller.signal.aborted) setError(failure(e))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const empty = tab === 'saved'
    ? ['No saved issues yet', 'Select Save on an issue in Discover to keep it here.']
    : tab === 'dismissed'
      ? ['No dismissed issues', 'Issues you dismiss appear here so you can restore them.']
      : !snapshot
        ? ['Find your first issue', 'Choose a language and select Search to see good first issues.']
        : !snapshot.items.length
          ? snapshot.partial
            ? ['No results in this partial search.', 'Refresh later to try again.']
            : ['No matches found.', 'Try another language or refresh later.']
          : snapshot.items.every((i) => lists[keyOf(i)]?.bucket === 'dismissed')
            ? ['All matches dismissed', 'Open Dismissed to restore an issue.']
            : ['No visible matches', 'Select Reset to clear filters or check Dismissed for hidden issues.']
  const notice = busy ? 'Searching...' : error
  return (
    <main>
      <header>
        <h1>
          First<span>Patch</span>
        </h1>
        <a href="/connect.html" target="_blank" rel="noopener">
          {profile ? 'Update profile' : 'Add GitHub username'}
        </a>
      </header>
      {profile && (
        <details className="profile">
          <summary>
            @{profile.login} &middot; {profile.count} public repos{' '}
            {profile.partial ? '(partial scan)' : ''}
          </summary>
          {(['languages', 'frameworks'] as const).map((group) => (
            <details key={group}>
              <summary>
                {group} &middot; {profile[group].map((s) => s.name).join(', ') || 'None detected'}
              </summary>
              {profile[group].map((s) => (
                <p key={s.name}>
                  {s.name} ({s.manual ? 'Manual' : s.repos.length}) &middot; {s.repos.join(', ')}
                </p>
              ))}
            </details>
          ))}
          <p>Lists stay in this browser when you clear or change profiles.</p>
          <button
            onClick={() => {
              try {
                localStorage.removeItem(settingsKey(profile.login))
                localStorage.removeItem('profile')
                setProfile(null)
              } catch {
                setStorageError('Could not clear profile.')
              }
            }}
          >
            Clear profile
          </button>
        </details>
      )}
      <nav aria-label="Issue lists">
        {(['discover', 'saved', 'dismissed'] as const).map((b) => (
          <button key={b} aria-pressed={tab === b} onClick={() => setTab(b)}>
            {b === 'discover' ? 'Discover' : b === 'saved' ? 'Saved' : 'Dismissed'}
            {b !== 'discover' ? ' ' + entries.filter((e) => e.bucket === b).length : ''}
          </button>
        ))}
      </nav>
      {tab === 'discover' ? (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void search(String(new FormData(e.currentTarget).get('language')))
            }}
          >
            <select
              name="language"
              aria-label="Language"
              value={language}
              onChange={(e) => void search(e.target.value)}
            >
              {languages.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button className="primary" disabled={busy}>
              {snapshot ? 'Refresh' : 'Search'}
            </button>
          </form>
          <div className="sort">
            <select
              aria-label="Sort by"
              value={filters.sort}
              onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
            >
              <option>Popular</option>
              <option>Best match</option>
              <option>Newest</option>
            </select>
            <select
              aria-label="Opening window"
              value={filters.days}
              onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) })}
            >
              {[7, 14, 30].map((d) => (
                <option value={d} key={d}>
                  Last {d} days
                </option>
              ))}
            </select>
            <button onClick={() => setFilters(defaults)}>Reset</button>
          </div>
          <details className="filters">
            <summary>
              {[
                'Filters',
                filters.min && filters.min + '+ stars',
                filters.max && 'Max ' + filters.max + ' comments',
                filters.unique && 'One per repo',
              ]
                .filter(Boolean)
                .join(' / ')}
            </summary>
            <div className="sort">
              <label>
                Minimum stars
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={filters.min}
                  onChange={(e) => setFilters({ ...filters, min: e.target.value.replace(/\D/g, '') })}
                />
              </label>
              <label>
                Max comments
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={filters.max}
                  onChange={(e) => setFilters({ ...filters, max: e.target.value.replace(/\D/g, '') })}
                />
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={filters.unique}
                onChange={(e) => setFilters({ ...filters, unique: e.target.checked })}
              />{' '}
              One per repository
            </label>
          </details>
        </>
      ) : (
        <div className="manage">
          Lists stay in this browser across profiles.
          {!!entries.length && (
            <button
              onClick={() => {
                if (confirm('Clear all saved and dismissed issues?')) {
                  persist({}, false)
                  setUndo(null)
                }
              }}
            >
              Clear lists
            </button>
          )}
        </div>
      )}
      <div role="status" className="status">
        {tab === 'discover' ? (
          <>
            {best &&
              snapshot &&
              cards.length > 0 &&
              !cards.some((i) => reasons(i, skills).length > 0) && (
                <p>No framework matches. Showing popular issues.</p>
              )}
            {notice && <p className={error ? 'warn' : ''}>{notice}</p>}
            {snapshot && (
              <p>
                {cards.length} shown &middot; {new Date(snapshot.fetchedAt).toLocaleString()}
                {snapshot.stale ? ' / Stale index' : ''}
                {snapshot.coverageLimited ? ' / Limited to top matches' : ''}
                {snapshot.partial ? ' / Incomplete results' : ''}
                {snapshot.rateLimited
                  ? ' ' + quota(snapshot.retryAfterSeconds, Date.parse(snapshot.fetchedAt))
                  : ''}
              </p>
            )}
          </>
        ) : (
          cards.length > 0 && cards.length + ' ' + tab + (cards.length === 1 ? ' issue' : ' issues')
        )}
        {!cards.length && (tab !== 'discover' || !notice) && (
          <div className="empty-state">
            <strong>{empty[0]}</strong>
            <p>{empty[1]}</p>
          </div>
        )}
      </div>
      {tab === 'discover' && busy && !cards.length && (
        <div className="skeleton" aria-hidden="true">
          {[0, 1].map((index) => (
            <div key={index}>
              <span />
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      )}
      {storageError && <p role="alert">{storageError}</p>}
      {undo && (
        <div className="manage">
          List updated{' '}
          <button
            onClick={() => {
              persist(undo, false)
              setUndo(null)
            }}
          >
            Undo
          </button>
        </div>
      )}
      {cards.map((i) => {
        const k = keyOf(i)
        return (
          <Card
            key={k}
            issue={i}
            reasons={best ? reasons(i, skills) : []}
            bucket={lists[k]?.bucket}
            evidence={checks[k] ?? lists[k]?.check}
            message={messages[k]}
            check={() => void check(i)}
            update={(b) => persist(change(lists, i, b, checks[k]))}
          />
        )
      })}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Popup />)
