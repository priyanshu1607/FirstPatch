import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

type Skill = { name:string; repos:string[] }
type Profile = {login:string; languages:Skill[]; frameworks:Skill[]; partial:boolean; count:number}
const relative = new Intl.RelativeTimeFormat('en')
function age(createdAt:string) {
  const minutes = Math.floor((Date.now() - Date.parse(createdAt)) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour')
  return relative.format(-Math.floor(minutes / 1440), 'day')
}

function Popup() {
  const profile:Profile|null=JSON.parse(localStorage.getItem('profile')??'null')
  const languages = profile?.languages.map(s=>s.name).filter(n=>/^[a-zA-Z0-9+#.-]{1,32}$/.test(n))??[]
  const [items, setItems] = useState<{ title: string; url: string; stars?: number; createdAt?: string; comments?: number }[]>([])
  const [message, setMessage] = useState('')
  return <main className="w-96 bg-slate-950 text-white p-5 text-sm">
    <h1 className="text-2xl font-bold">First<span className="text-teal-300">Patch</span></h1>
    <p className="my-3 text-slate-300">Find unassigned good first issues on GitHub.</p>
    <section className="my-4 rounded-lg bg-slate-900 p-3 space-y-2">
      {profile && <>
        <strong>@{profile.login}</strong>
        <p className="text-slate-300">{profile.count} public repositories {profile.partial?'(partial scan)':''}</p>
        {(['languages','frameworks'] as const).map(group=><details key={group}>
          <summary className="cursor-pointer capitalize">{group} &middot; {profile[group].map(s=>s.name).join(', ')||'None detected'}</summary>
          {profile[group].map(s=><p className="mt-1 text-xs text-slate-300" key={s.name}>{s.name} ({s.repos.length}) &middot; {s.repos.join(', ')}</p>)}
        </details>)}
      </>}
      <a href="/connect.html" target="_blank" rel="noopener" className="inline-block font-semibold text-teal-300">{profile?'Update profile':'Add GitHub username'}</a>
      {profile && <button className="ml-4" onClick={()=>{localStorage.removeItem('profile');location.reload()}}>Clear profile</button>}
    </section>
    <form className="flex gap-2" onSubmit={async e => {
      e.preventDefault()
      const language = new FormData(e.currentTarget).get('language') as string
      setItems([])
      setMessage('Searching...')
      try {
        const result = await fetch('http://127.0.0.1:3000/issues?' + new URLSearchParams({ language }))
        if (!result.ok) throw Error()
        const issues = await result.json()
        setItems(issues)
        setMessage(issues.length ? '' : 'No matches found.')
      } catch { setMessage('Search failed. Check the API and GitHub availability.') }
    }}>
      <select aria-label="Language" className="bg-slate-800 p-2 rounded grow" name="language">
        {[...new Set([...languages,'TypeScript','Python','JavaScript','Go','Java','Rust','C++','C#'])].map(l => <option key={l}>{l}</option>)}
      </select>
      <button disabled={message === 'Searching...'} className="bg-teal-300 text-slate-950 rounded px-4 font-semibold">Search</button>
    </form>
    <p role="status" className="mt-3">{message}</p>
    {items.map(i => <a key={i.url} href={i.url} target="_blank" rel="noopener noreferrer" className="block border-t border-slate-700 py-3 hover:text-teal-300">
      <span className="block text-xs text-teal-300">{i.url.split('/').slice(3,5).join('/')}{i.stars != null && <> &middot; &#9733; {i.stars.toLocaleString()}</>}</span>{i.title}
      <span className="mt-1 block text-xs text-slate-300">
        {i.createdAt && <time dateTime={i.createdAt} title={new Date(i.createdAt).toLocaleString()}>Opened {age(i.createdAt)}</time>}
        {i.createdAt && i.comments != null && ' \u00b7 '}
        {i.comments != null && <>{i.comments.toLocaleString()} {i.comments === 1 ? 'comment' : 'comments'}</>}
      </span>
    </a>)}
  </main>
}
createRoot(document.getElementById('root')!).render(<Popup />)
