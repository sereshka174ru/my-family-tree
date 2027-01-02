const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const headers = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  'X-Content-Type-Options': 'nosniff',
}
const fail = (status) => new Response('{}', { status, headers })

export default {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname !== '/api/family' || url.search) return fail(400)
    const { method } = request
    if (method !== 'GET' && method !== 'POST') return fail(405)
    const origin = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
    const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(origin) ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return fail(503)

    const authorization = request.headers.get('authorization') || ''
    const match = /^Bearer [\w-]+\.([\w-]+)\.[\w-]+$/.exec(authorization)
    if (!match || authorization.length > 8192) return fail(401)
    // Only derive a filter here. Supabase verifies the signature and enforces RLS.
    let user
    try {
      const claims = JSON.parse(Buffer.from(match[1], 'base64url').toString())
      if (claims?.role !== 'authenticated' || typeof claims.sub !== 'string' ||
          !uuid.test(claims.sub)) return fail(401)
      user = claims.sub
    } catch {
      return fail(401)
    }

    let path = '/rest/v1/tree_members?select=tree_id,role,family_trees(name)&user_id=eq.' + user
    let body
    if (method === 'POST') {
      if (request.headers.get('content-type') !== 'application/json') return fail(415)
      try {
        const raw = await request.text()
        if (raw.length > 128) return fail(413)
        const data = JSON.parse(raw)
        if (typeof data?.t !== 'string' || !uuid.test(data.t) || Object.keys(data).length !== 1)
          return fail(400)
        path = '/rest/v1/rpc/family_data'
        body = JSON.stringify({ t: data.t })
      } catch {
        return fail(400)
      }
    }
    const signal = AbortSignal.timeout(15000)
    try {
      const result = await fetch(origin + path, {
        method, body, signal, redirect: 'error', cache: 'no-store',
        headers: { authorization, apikey: key, 'Content-Type': 'application/json' },
      })
      if (!result.ok) return fail([401, 403, 429].includes(result.status) ? result.status : 502)
      const data = await result.json()
      if (method === 'GET' ? !Array.isArray(data) : !Array.isArray(data?.persons)) return fail(502)
      return Response.json(data, { headers })
    } catch {
      return fail(signal.aborted ? 504 : 502)
    }
  },
}
