// Started by load.py against an ephemeral loopback fixture server.
const languages = ['TypeScript', 'Python', 'Go', 'C++']
const deadline = AbortSignal.timeout(30000)
async function measure(origin, concurrency, requests) {
  const times = []
  let failures = 0
  let next = 0
  const start = performance.now()
  async function client() {
    while (next < requests) {
      deadline.throwIfAborted()
      const language = languages[next++ % languages.length]
      const target = origin + '/candidates?' + new URLSearchParams({ language })
      const sent = performance.now()
      try {
        const response = await fetch(target, { signal: deadline, redirect: 'error' })
        const data = (await response.json()).items
        if (response.status !== 200 || data.length !== 10 ||
            data[0].title !== language + ' task 0') {
          failures++
        } else {
          times.push(performance.now() - sent)
        }
      } catch {
        failures++
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, client))
  const elapsed = performance.now() - start
  times.sort((a, b) => a - b)
  const percentile = p => times[Math.ceil(times.length * p) - 1]?.toFixed(2)
  if (failures) process.exitCode = 1
  return {
    concurrency, requests, failures,
    successfulRps: Math.round(times.length * 1000 / elapsed),
    p50ms: percentile(0.50), p95ms: percentile(0.95), p99ms: percentile(0.99),
  }
}

const origin = 'http://127.0.0.1:' + process.argv[2]
const warmup = await measure(origin, 16, 160)
if (warmup.failures) throw Error('Load test warmup failed')
for (const clients of [1, 8, 32]) {
  console.log(JSON.stringify(await measure(origin, clients, 2000)))
}
