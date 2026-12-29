import { type Issue, type Bucket, type Evidence } from '../../shortlist'
const relative = new Intl.RelativeTimeFormat('en')
function age(createdAt: string) {
  const minutes = Math.floor((Date.now() - Date.parse(createdAt)) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour')
  return relative.format(-Math.floor(minutes / 1440), 'day')
}
const external = { target: '_blank', rel: 'noopener noreferrer' }

type Props = {
  reasons: string[]
  issue: Issue
  bucket?: Bucket
  evidence?: Evidence
  message?: string
  update: (b: Bucket | null) => void
  check: () => void
}

export function Card({ reasons, issue: i, bucket, evidence: e, message, update, check }: Props) {
  const repo = i.url.split('/').slice(3, 5).join('/')
  const finding =
    e &&
    [
      e.state === 'closed' ? 'Closed' : 'Open',
      e.assigned ? 'Assigned' : 'Unassigned',
      e.linkedPrStatus === 'open'
        ? 'Open PR references this issue'
        : e.linkedPrStatus === 'none'
          ? 'No open PR reference found'
          : 'PR status unknown',
    ].join(' / ')
  return (
    <article>
      <a {...external} href={i.url} className="issue">
        <span className="repo">
          {repo} &middot; &#9733; {i.stars.toLocaleString()}
        </span>
        <strong>{i.title}</strong>
        <span className="muted">
          <time dateTime={i.createdAt} title={new Date(i.createdAt).toLocaleString()}>
            Opened {age(i.createdAt)}
          </time>
          {' \u00b7 '}
          {i.comments.toLocaleString()} {i.comments === 1 ? 'comment' : 'comments'}
        </span>
      </a>
      {reasons.length > 0 && <p className="repo">Matches {reasons.join(', ')}</p>}
      <div className="actions">
        <button onClick={() => update(bucket === 'saved' ? null : 'saved')}>
          {bucket === 'saved' ? 'Unsave' : 'Save'}
        </button>
        <button onClick={check} disabled={message === 'Checking...'}>
          Check availability
        </button>
        <button onClick={() => update(bucket === 'dismissed' ? null : 'dismissed')}>
          {bucket === 'dismissed' ? 'Restore' : 'Dismiss'}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {e && (
        <div className="evidence">
          <p className={e.state === 'closed' || e.assigned || e.linkedPrStatus === 'open' ? 'warn' : ''}>
            {finding}
          </p>
          {e.state === 'open' && (e.assigned || e.linkedPrStatus === 'open') && (
            <strong>Someone may already be working on this.</strong>
          )}
          <p>Checked {new Date(e.checkedAt).toLocaleString()}</p>
          <a {...external} href={e.evidenceUrl}>
            View evidence
          </a>{' '}
          &middot;{' '}
          <a {...external} href={e.guideUrl}>
            {e.guideUrl.includes('/blob/') ? 'Contribution guide' : 'Repository'}
          </a>
        </div>
      )}
    </article>
  )
}
