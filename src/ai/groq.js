// Asks a model on Groq for a proposal. The request goes to /api/groq, and the Vite
// server (vite.config.js) adds the key from .env.local, so the browser never sees it.
import { z } from 'zod'
import { reviewChanges } from '../domain/validator.js'
import { ProposalSchema, SYSTEM, buildRequest } from './prompt.js'

export const MODEL = 'openai/gpt-oss-120b'

const { $schema, ...schema } = z.toJSONSchema(ProposalSchema)

async function complete(messages, retry = true, effort = 'medium') {
  let response
  try {
    response = await fetch('/api/groq/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages,
        reasoning_effort: effort,
        max_completion_tokens: 4000,
        response_format: { type: 'json_schema', json_schema: { name: 'proposal', strict: true, schema } },
      }),
    })
  } catch {
    throw new Error('Could not reach the server. Check that npm run dev is running.')
  }
  if (response.status === 401) throw new Error('Groq rejected the API key. Check GROQ_API_KEY in .env.local, then restart the app.')
  if (response.status === 404) throw new Error('The AI connection only works through npm run dev or npm run preview.')
  if (response.status === 429) {
    const wait = Math.ceil(Number(response.headers.get('retry-after')))
    if (retry && wait > 0 && wait <= 30) {
      await new Promise((done) => setTimeout(done, wait * 1000))
      return complete(messages, false, effort)
    }
    throw new Error(`Groq rate limit reached. Try again in ${wait > 0 ? `${wait} seconds` : 'a minute'}.`)
  }
  const body = await response.json().catch(() => null)
  if (body?.error?.code === 'json_validate_failed') {
    // Usually long reasoning used up the token limit before the JSON was finished.
    if (effort !== 'low') return complete(messages, retry, 'low')
    throw new Error('The AI could not finish an answer. Try a smaller request.')
  }
  if (!response.ok) throw new Error(`Groq error: ${body?.error?.message ?? response.status}`)
  return body?.choices?.[0]?.message?.content ?? ''
}

function read(content) {
  try {
    return ProposalSchema.parse(JSON.parse(content))
  } catch {
    throw new Error('The AI returned an answer the app could not read. Try again.')
  }
}

export async function askGroq(message, entries, data) {
  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: buildRequest(message, entries, data) },
  ]
  const content = await complete(messages)
  const proposal = read(content)
  if (!proposal.changes.length) return proposal
  const review = reviewChanges(entries, proposal.changes, data)
  if (review.ok) return proposal

  // One chance to correct itself. The screen validates whatever comes back again.
  const reasons = review.conflicts.map((c) => `- ${c.message}`).join('\n')
  try {
    return read(
      await complete([
        ...messages,
        { role: 'assistant', content },
        {
          role: 'user',
          content: `The application rejected these changes:\n${reasons}\nPropose a corrected full list of changes for the same request. If the request itself cannot be met within the rules, return no changes and say why.`,
        },
      ]),
    )
  } catch {
    return proposal
  }
}
