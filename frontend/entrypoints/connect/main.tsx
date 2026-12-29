import { api } from '../../api'
import { Editor } from './Editor'
import type { Profile } from '../../skills'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../popup/style.css'

async function request(body: object) {
  const response = await fetch(api + 'profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  if (!response.ok) {
    const delay = response.status === 429 ? response.headers.get('Retry-After') : null
    throw Error(
      data.error +
        (delay
          ? '. Retry after ' + new Date(Date.now() + Number(delay) * 1000).toLocaleTimeString()
          : ''),
    )
  }
  return data
}

function Connect() {
  const [profile, setProfile] = useState<Profile | null>(() => {
    try {
      return JSON.parse(localStorage.getItem('profile') ?? 'null')
    } catch {
      return null
    }
  })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function run(username: string) {
    setBusy(true)
    setMessage('Reading public repositories...')
    try {
      const profile = await request({ username })
      localStorage.setItem('profile', JSON.stringify(profile))
      setProfile(profile)
      setMessage('Profile saved for @' + profile.login + '. Open FirstPatch to see your skills.')
    } catch (e) {
      setMessage(
        e instanceof TypeError ? 'Check that the FirstPatch API is running.' : (e as Error).message,
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8 text-base [overflow-wrap:anywhere]">
      <section className="mx-auto mt-4 sm:mt-16 max-w-lg space-y-5">
        <p className="text-teal-300 font-bold">FirstPatch</p>
        <h1 className="text-2xl sm:text-3xl font-bold">Discover your skills</h1>
        <p>
          We check up to eight recent public repositories you own, excluding forks and archives. Your
          profile stays in this browser. Changing usernames keeps each user's edits on this device. Saved
          and dismissed issues stay separate from your profile. Clear lists separately in Saved or
          Dismissed.
        </p>
        <form
          className="border-t border-slate-700 pt-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void run(String(new FormData(e.currentTarget).get('username')).trim())
          }}
        >
          <label htmlFor="username">GitHub username</label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="username"
              required
              name="username"
              defaultValue={profile?.login ?? ''}
              placeholder="octocat"
              pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,38}"
              className="bg-slate-800 rounded p-3 min-w-0 flex-1"
            />
            <button
              disabled={busy}
              className="bg-teal-300 text-slate-950 rounded px-4 py-3 font-semibold"
            >
              Scan repos
            </button>
          </div>
        </form>
        <p role="status">{message}</p>
        {profile && !busy && <Editor key={profile.login} profile={profile} />}
      </section>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Connect />)
