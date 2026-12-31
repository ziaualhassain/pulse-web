declare const process: { env: Record<string, string | undefined> }

type ChatRole = 'user' | 'assistant'
type ChatTurn = { role: ChatRole; content: string }

const rateLimitWindowMs = 60_000
const rateLimitMaxRequests = 15
const rateLimits = new Map<string, number[]>()

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function getClientKey(request: Request) {
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',').map((ip) => ip.trim()).filter(Boolean).at(-1)
  return forwardedFor || request.headers.get('x-real-ip') || 'unknown'
}

function allowRequest(clientKey: string) {
  const now = Date.now()
  for (const [key, timestamps] of rateLimits) {
    const recent = timestamps.filter((timestamp) => now - timestamp < rateLimitWindowMs)
    if (recent.length) rateLimits.set(key, recent)
    else rateLimits.delete(key)
  }

  const requests = rateLimits.get(clientKey) ?? []
  if (requests.length >= rateLimitMaxRequests) return false
  if (rateLimits.size >= 1000 && !rateLimits.has(clientKey)) return false
  rateLimits.set(clientKey, [...requests, now])
  return true
}

function validateMessages(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 12) return null
  const messages: ChatTurn[] = []
  let totalLength = 0

  for (const item of value) {
    if (!isRecord(item) || (item.role !== 'user' && item.role !== 'assistant') || typeof item.content !== 'string') return null
    const content = item.content.trim()
    if (!content || content.length > 2000) return null
    totalLength += content.length
    if (totalLength > 8000) return null
    messages.push({ role: item.role, content })
  }
  return messages.at(-1)?.role === 'user' ? messages : null
}

export default {
  async fetch(request: Request) {
    if (request.method === 'GET') return json({ configured: Boolean(process.env.OPENAI_API_KEY) })
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) return json({ error: 'Cross-origin requests are not allowed.' }, 403)
    if (!request.headers.get('content-type')?.includes('application/json')) return json({ error: 'Expected a JSON request.' }, 415)
    if (Number(request.headers.get('content-length')) > 12_000) return json({ error: 'This message is too long.' }, 413)

    const apiKey = process.env.OPENAI_API_KEY
    if (!apiKey) return json({ error: 'Pulse AI is not configured. Add OPENAI_API_KEY to the Vercel environment settings.' }, 503)
    if (!allowRequest(getClientKey(request))) return json({ error: 'Pulse AI is receiving too many requests. Please try again in a minute.' }, 429)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json({ error: 'The request body must be valid JSON.' }, 400)
    }
    const messages = isRecord(body) ? validateMessages(body.messages) : null
    if (!messages) return json({ error: 'Send up to 12 non-empty messages, each up to 2,000 characters.' }, 400)

    let upstream: Response
    try {
      upstream = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: 'You are Pulse, a thoughtful and practical planning companion. Help the user turn intentions into manageable next steps. Be warm, concise, and honest about uncertainty.' },
            ...messages,
          ],
          max_tokens: 500,
        }),
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      return json({ error: 'Pulse AI could not reach OpenAI. Please try again shortly.' }, 502)
    }

    if (!upstream.ok) {
      if (upstream.status === 429) return json({ error: 'OpenAI is temporarily busy. Please try again shortly.' }, 503)
      if (upstream.status === 401 || upstream.status === 403) return json({ error: 'OpenAI rejected the server key. Check OPENAI_API_KEY in Vercel.' }, 502)
      return json({ error: 'Pulse AI could not complete the request. Please try again shortly.' }, 502)
    }

    let result: unknown
    try {
      result = await upstream.json()
    } catch {
      return json({ error: 'Pulse AI returned an unreadable response. Please try again.' }, 502)
    }
    if (!isRecord(result) || !Array.isArray(result.choices) || !isRecord(result.choices[0])) {
      return json({ error: 'Pulse AI returned an unreadable response. Please try again.' }, 502)
    }
    const message = result.choices[0].message
    if (!isRecord(message) || typeof message.content !== 'string' || !message.content.trim()) {
      return json({ error: 'Pulse AI did not return a reply. Please try again.' }, 502)
    }
    return json({ reply: message.content.trim() })
  },
}
