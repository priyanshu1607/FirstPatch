import { useState } from 'react'
import { blank, preferences, effective, settingsKey, type Profile, type Preferences } from '../../skills'
export function Editor({ profile }: { profile: Profile }) {
  const [p, set] = useState(() => preferences(profile.login))
  const [error, setError] = useState('')
  const view = effective(profile, p)
  function save(next: Preferences) {
    try {
      localStorage.setItem(settingsKey(profile.login), JSON.stringify(next))
      set(next)
      setError('')
    } catch {
      setError('Could not save changes to this browser.')
    }
  }
  return (
    <section className="space-y-4 border-t border-slate-700 pt-4">
      <h2 className="font-semibold text-xl">Skills for @{profile.login}</h2>
      <p>Changes save in this browser. Reopen the popup to use them.</p>
      {profile.partial && (
        <p className="text-amber-300">Partial scan. Some files or projects were skipped.</p>
      )}
      <details>
        <summary className="cursor-pointer text-teal-300">Included projects ({view.count})</summary>
        {(profile.sampledRepos ?? []).map((name) => (
          <label className="block py-1" key={name}>
            <input
              type="checkbox"
              checked={!p.excluded.includes(name)}
              onChange={(e) =>
                save({
                  ...p,
                  excluded: e.target.checked
                    ? p.excluded.filter((r) => r !== name)
                    : [...p.excluded, name],
                })
              }
            />{' '}
            {name}
          </label>
        ))}
        {!profile.sampledRepos && <p>Rescan to choose projects.</p>}
      </details>
      {(['languages', 'frameworks'] as const).map((key) => {
        const single = key === 'languages' ? 'language' : 'framework'
        function update(value: string, add: boolean) {
          const name = value.trim(),
            lower = name.toLowerCase()
          if (!name || (key === 'languages' && !/^[a-z0-9+#.-]{1,32}$/i.test(name))) {
            setError('Enter a supported ' + single + ' name.')
            return
          }
          const added = p.added[key].filter((s) => s.toLowerCase() !== lower)
          const removed = p.removed[key].filter((s) => s !== lower)
          if (add) added.push(name)
          else removed.push(lower)
          save({ ...p, added: { ...p.added, [key]: added }, removed: { ...p.removed, [key]: removed } })
        }
        return (
          <div key={key} className="space-y-2">
            <h3 className="capitalize font-semibold">{key}</h3>
            {view[key].map((s) => (
              <div key={s.name} className="flex flex-wrap justify-between gap-2 text-sm">
                <span>
                  {s.name} &middot; {s.manual ? 'Manual' : s.repos.join(', ')}
                </span>
                <button
                  aria-label={'Remove ' + s.name}
                  className="text-teal-300"
                  onClick={() => update(s.name, false)}
                >
                  Remove
                </button>
              </div>
            ))}
            <form
              className="flex gap-2 flex-wrap"
              onSubmit={(e) => {
                e.preventDefault()
                update(String(new FormData(e.currentTarget).get('name')), true)
                e.currentTarget.reset()
              }}
            >
              <input
                required
                name="name"
                maxLength={40}
                aria-label={'New ' + single}
                className="bg-slate-800 p-2 rounded min-w-0 flex-auto"
                placeholder={'New ' + single}
              />
              <button className="text-teal-300" aria-label={'Add ' + single}>
                Add
              </button>
            </form>
          </div>
        )
      })}
      <button className="text-teal-300" onClick={() => save(blank)}>
        Reset to scanned skills
      </button>
      <p role="alert">{error}</p>
    </section>
  )
}
