import { afterEach, expect, it, vi } from 'vitest'
import { askGroq } from '../src/ai/groq.js'
import { at, sampleData } from './helpers.js'

const data = sampleData()
const entries = [at('c1#1', 'Tuesday', 's1', 'R-101', 'T-01'), at('c5#1', 'Tuesday', 's2', 'R-102', 'T-01')]
const answer = (slotId) =>
  Response.json({ choices: [{ message: { content: JSON.stringify({ reply: 'ok', changes: [{ id: 'c5#1', day: null, slotId, roomId: null, instructorId: null }] }) } }] })

afterEach(() => vi.unstubAllGlobals())

it('sends a conflicting AI suggestion back once with the reasons', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(answer('s1')).mockResolvedValueOnce(answer('s3'))
  vi.stubGlobal('fetch', fetch)
  const p = await askGroq('move it', entries, data)
  expect(p.changes[0].slotId).toBe('s3')
  expect(JSON.parse(fetch.mock.calls[1][1].body).messages.at(-1).content).toContain('Dr. Ayesha Khan would teach')
})

it('explains a rejected key', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
  await expect(askGroq('x', entries, data)).rejects.toThrow('.env.local')
})

it('waits out a short rate limit and tries again', async () => {
  vi.useFakeTimers()
  const limited = new Response('{}', { status: 429, headers: { 'retry-after': '3' } })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(limited).mockResolvedValueOnce(answer('s3')))
  const result = askGroq('move it', entries, data)
  await vi.advanceTimersByTimeAsync(3000)
  expect((await result).changes[0].slotId).toBe('s3')
  vi.useRealTimers()
})

it('retries with less reasoning when the JSON was cut off', async () => {
  const cut = Response.json({ error: { code: 'json_validate_failed', message: 'x' } }, { status: 400 })
  const fetch = vi.fn().mockResolvedValueOnce(cut).mockResolvedValueOnce(answer('s3'))
  vi.stubGlobal('fetch', fetch)
  expect((await askGroq('move it', entries, data)).changes[0].slotId).toBe('s3')
  expect(JSON.parse(fetch.mock.calls[1][1].body).reasoning_effort).toBe('low')
})
