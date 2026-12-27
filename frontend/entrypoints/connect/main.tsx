import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../popup/style.css'

async function request(body:object) {
  const response=await fetch('http://127.0.0.1:3000/profile',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  })
  const data=await response.json()
  if(!response.ok) throw Error(data.error)
  return data
}

function Connect(){
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  async function run(username:string){
    setBusy(true)
    setMessage('Reading public repositories...')
    try {
      const profile=await request({username})
      localStorage.setItem('profile',JSON.stringify(profile))
      setMessage('Profile saved for @'+profile.login+'. Open FirstPatch to see your skills.')
    } catch(e) {setMessage(e instanceof TypeError?'Check that the FirstPatch API is running.':(e as Error).message)}
    finally{setBusy(false)}
  }
  return <main className="min-h-screen bg-slate-950 text-slate-100 p-8 text-base">
    <section className="mx-auto mt-16 max-w-lg space-y-5">
      <p className="text-teal-300 font-bold">FirstPatch</p>
      <h1 className="text-3xl font-bold">Discover your skills</h1>
      <p>We check up to eight recent public repositories you own, excluding forks and archives. Only the resulting profile is saved in this extension.</p>
      <form className="border-t border-slate-700 pt-5 space-y-3" onSubmit={e=>{e.preventDefault();void run(String(new FormData(e.currentTarget).get('username')).trim())}}>
        <label htmlFor="username">GitHub username</label>
        <div className="flex gap-3"><input id="username" required name="username" defaultValue={JSON.parse(localStorage.getItem("profile")??"null")?.login??""} placeholder="octocat" pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,38}" className="bg-slate-800 rounded p-3 grow"/>
        <button disabled={busy} className="bg-teal-300 text-slate-950 rounded px-4 font-semibold">Scan repos</button></div>
      </form>
      <p role="status">{message}</p>
    </section>
  </main>
}
createRoot(document.getElementById('root')!).render(<Connect />)
