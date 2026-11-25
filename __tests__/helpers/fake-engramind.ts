import { createHash } from 'node:crypto'
import { matchesFilter, sortDocs } from './mongo-filter'

/**
 * Engramind falso para os testes da ZC-2: só as rotas do contrato que o CRM usa (qualquer outra → 405,
 * como o serviço real), com tokens de app e de agente, canais criados por assinatura exata, alcance por
 * assinatura (exata ou prefixo), `key` + `upsert`, contexto `tagged` com `If-None-Match` e o modo "fora do
 * ar" (`down = true`: o `fetch` falha como rede caída). Substitui o `fetch` global (`vi.stubGlobal`).
 */

export const APP_TOKEN = 'eng.tk_app.segredo-do-app'
export const AGENT_SLUG = 'zaturno/agente-vendedor'

type Origin = { source: string; label?: string | null }

export interface FakeMemory {
  id: string
  channel: string
  channel_id: string
  title: string
  title_state: 'pending'
  text: string
  category: string
  status: 'active' | 'permanent' | 'archived'
  version: number
  key: string | null
  origin: Origin | null
  last_origin: Origin | null
  author: { app: string; app_id: string; agent: string | null; agent_id: string | null }
  created_at: string
  updated_at: string
  archived_at: string | null
}

interface FakeToken {
  id: string
  secret: string
  kind: 'app' | 'agent'
  agent: string | null
  scopes: string[]
  status: 'active' | 'revoked'
  expires_at: string | null
}

const json = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const error = (status: number, code: string, message = code, details?: unknown) => json(status, { error: { code, message, details } })
const firstSentence = (text: string) => (text.split(/(?<=[.!?])\s|\n/)[0] ?? text).slice(0, 100)

export function createFakeEngramind() {
  let seq = 0
  let clock = Date.parse('2026-11-20T12:00:00Z')
  const now = () => new Date((clock += 1000)).toISOString()
  const state = {
    down: false,
    /** Atraso de cada resposta (Engramind lento). */
    delayMs: 0,
    channels: new Map<string, { slug: string; name: string; description: string | null; archived_at: string | null }>(),
    subscriptions: [] as Array<{ id: string; agent: string; target: string; mode: string }>,
    memories: new Map<string, FakeMemory>(),
    /** `similar` devolvido por `GET /v1/memories/{id}` (ZC-36). */
    similar: new Map<string, Array<{ id: string; channel: string; score: number }>>(),
    agents: new Map<string, { slug: string; disabled_at: string | null }>(),
    tokens: [{ id: 'tk_app', secret: APP_TOKEN, kind: 'app', agent: null, scopes: ['read', 'write'], status: 'active', expires_at: null }] as FakeToken[],
    webhook: null as { url: string; secret: { configured: boolean; updated_at: string | null } } | null,
    requests: [] as Array<{ method: string; path: string; body: unknown; headers: Record<string, string> }>,
  }

  const tokenOf = (headers: Headers) => state.tokens.find((token) => `Bearer ${token.secret}` === headers.get('authorization') && token.status === 'active') ?? null
  const reaches = (agent: string, channel: string) =>
    state.subscriptions.some((sub) => sub.agent === agent && (sub.target.endsWith('*') ? channel.startsWith(sub.target.slice(0, -1)) : sub.target === channel))
  const canReach = (token: FakeToken, channel: string) => token.kind === 'agent' && token.agent !== null && reaches(token.agent, channel)

  function view(memory: FakeMemory) {
    return { ...memory }
  }

  function contextOf(token: FakeToken, channels: string[]) {
    const lines = channels
      .filter((channel) => canReach(token, channel))
      .flatMap((channel) => sortDocs([...state.memories.values()].filter((memory) => memory.channel === channel && memory.status !== 'archived') as unknown as Record<string, unknown>[], { created_at: 1 }) as unknown as FakeMemory[])
      .map((memory) => `#${memory.id}: ${memory.text}`)
    const content = lines.length ? `<memories>\n${lines.join('\n')}\n</memories>` : ''
    return { content, version: createHash('sha1').update(content).digest('hex').slice(0, 12), counts: { full: lines.length, titles: 0, overflow: 0 }, rendered_tokens: lines.length * 10, format: 'tagged' }
  }

  async function handle(method: string, url: URL, headers: Headers, body: Record<string, unknown> | null): Promise<Response> {
    const path = url.pathname
    if (path === '/health/ready') return json(200, { status: 'ready' })
    const token = tokenOf(headers)
    if (!token) return error(401, 'AUTH_INVALID')
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent)

    if (method === 'GET' && path === '/v1/whoami') return json(200, { token_id: token.id, kind: token.kind, scopes: token.scopes, app: { id: 'app_1', slug: 'zaturno' }, agent: token.agent ? { id: 'ag_1', slug: token.agent } : null, operations: [] })

    if (method === 'GET' && path === '/v1/context') {
      const channels = (url.searchParams.get('channels') ?? '').split(',').filter(Boolean)
      const result = contextOf(token, channels)
      if (headers.get('if-none-match') === `"${result.version}"`) return new Response(null, { status: 304 })
      return json(200, result)
    }

    if (parts[1] === 'memories') {
      if (method === 'GET' && parts.length === 2) {
        const channels = (url.searchParams.get('channels') ?? '').split(',').filter(Boolean)
        const statuses = (url.searchParams.get('status') ?? 'active,permanent').split(',')
        const key = url.searchParams.get('key')
        const list = [...state.memories.values()]
          .filter((memory) => canReach(token, memory.channel) && (!channels.length || channels.includes(memory.channel)) && statuses.includes(memory.status) && (!key || memory.key === key))
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        return json(200, { memories: list.map(view), next_cursor: null })
      }
      if (method === 'POST' && parts.length === 2) {
        const channel = String(body?.channel ?? '')
        if (!state.channels.has(channel)) return error(404, 'CHANNEL_NOT_FOUND', 'Canal não encontrado', { channel })
        if (!canReach(token, channel)) return error(403, 'CHANNEL_NOT_SUBSCRIBED', 'Canal não assinado', { channel })
        const text = String(body?.text ?? '')
        if (text.length < 3 || text.length > 2000) return error(400, 'VALIDATION_ERROR', 'Texto fora do limite', { field: 'text' })
        const key = (body?.key as string | undefined) ?? null
        const origin = (body?.origin as Origin | undefined) ?? null
        const existing = key ? [...state.memories.values()].find((memory) => memory.channel === channel && memory.key === key) : undefined
        if (existing) {
          if (!body?.upsert) return error(409, 'MEMORY_KEY_EXISTS', 'Chave existente', { existing_id: existing.id })
          Object.assign(existing, { text, title: firstSentence(text), status: 'active', archived_at: null, last_origin: origin ?? existing.last_origin, version: existing.version + 1, updated_at: now() })
          return json(200, { memory: view(existing), duplicate: false, similar: [], created: false })
        }
        const at = now()
        const memory: FakeMemory = {
          id: `m_${(++seq).toString().padStart(6, '0')}`,
          channel,
          channel_id: `ch_${channel}`,
          title: firstSentence(text),
          title_state: 'pending',
          text,
          category: 'PROJECT_RULES',
          status: 'active',
          version: 1,
          key,
          origin,
          last_origin: origin,
          author: { app: 'zaturno', app_id: 'app_1', agent: token.agent, agent_id: token.agent ? 'ag_1' : null },
          created_at: at,
          updated_at: at,
          archived_at: null,
        }
        state.memories.set(memory.id, memory)
        return json(201, { memory: view(memory), duplicate: false, similar: [], created: true })
      }
      const memory = state.memories.get(parts[2] ?? '')
      if (!memory || !canReach(token, memory.channel)) return error(404, 'MEMORY_NOT_FOUND', 'Memória não encontrada')
      if (method === 'GET' && parts.length === 3) return json(200, { ...view(memory), similar: state.similar.get(memory.id) ?? [] })
      if (method === 'GET' && parts[3] === 'history') return json(200, { revisions: [], next_cursor: null })
      if (method === 'POST' && (parts[3] === 'pin' || parts[3] === 'unpin' || parts[3] === 'restore')) {
        Object.assign(memory, { status: parts[3] === 'pin' ? 'permanent' : 'active', archived_at: null, updated_at: now() })
        return json(200, view(memory))
      }
      if (method === 'POST' && parts[3] === 'move') {
        const to = String(body?.to ?? '')
        if (!canReach(token, to)) return error(403, 'CHANNEL_NOT_SUBSCRIBED', 'Canal não assinado', { channel: to })
        Object.assign(memory, { channel: to, channel_id: `ch_${to}`, updated_at: now() })
        return json(200, view(memory))
      }
      if (method === 'PATCH' && parts.length === 3) {
        Object.assign(memory, { text: String(body?.text ?? memory.text), title: firstSentence(String(body?.text ?? memory.text)), last_origin: (body?.origin as Origin | undefined) ?? memory.last_origin, version: memory.version + 1, updated_at: now() })
        return json(200, { memory: view(memory), duplicate: false, similar: [] })
      }
      if (method === 'DELETE' && parts.length === 3) {
        state.memories.delete(memory.id)
        return json(204, null)
      }
      if (method === 'POST' && parts[3] === 'archive') {
        Object.assign(memory, { status: 'archived', archived_at: now(), updated_at: now() })
        return json(200, view(memory))
      }
    }

    if (token.kind !== 'app') return error(403, 'SCOPE_REQUIRED')

    if (method === 'POST' && path === '/v1/subscriptions') {
      const { agent, target, mode } = body as { agent: string; target: string; mode: string }
      const existing = state.subscriptions.find((sub) => sub.agent === agent && sub.target === target)
      if (existing) {
        if (existing.mode !== mode) return error(409, 'SUBSCRIPTION_EXISTS', 'Assinatura existente', { existing: { id: existing.id } })
        return json(200, { ...existing, created: false })
      }
      const sub = { id: `sub_${++seq}`, agent, target, mode }
      state.subscriptions.push(sub)
      let channelCreated = false
      if (!target.endsWith('*') && !state.channels.has(target)) {
        state.channels.set(target, { slug: target, name: target, description: null, archived_at: null })
        channelCreated = true
      }
      return json(201, { ...sub, created: true, channel_created: channelCreated })
    }
    if (method === 'PATCH' && parts[1] === 'subscriptions') {
      const sub = state.subscriptions.find((item) => item.id === parts[2])
      if (!sub) return error(404, 'SUBSCRIPTION_NOT_FOUND')
      Object.assign(sub, { mode: (body as { mode?: string }).mode ?? sub.mode })
      return json(200, sub)
    }
    if (method === 'GET' && path === '/v1/subscriptions') return json(200, { subscriptions: state.subscriptions.filter((sub) => sub.agent === url.searchParams.get('agent')), next_cursor: null })
    if (parts[1] === 'channels' && parts[2]) {
      const channel = state.channels.get(parts[2])
      if (!channel) return error(404, 'CHANNEL_NOT_FOUND')
      if (method === 'GET' && parts.length === 3) return json(200, { id: `ch_${channel.slug}`, ...channel })
      if (method === 'PATCH') return json(200, Object.assign(channel, { name: (body as { name?: string }).name ?? channel.name, description: (body as { description?: string | null }).description ?? channel.description }))
      if (method === 'POST' && parts[3] === 'restore') return json(200, Object.assign(channel, { archived_at: null }))
    }
    if (method === 'POST' && path === '/v1/agents') {
      const slug = `${body?.app}/${body?.slug}`
      const existing = state.agents.get(slug)
      if (existing) return json(200, { slug: body?.slug, qualified_slug: slug, disabled_at: existing.disabled_at, created: false })
      state.agents.set(slug, { slug, disabled_at: null })
      return json(201, { slug: body?.slug, qualified_slug: slug, disabled_at: null, created: true })
    }
    if (parts[1] === 'agents' && parts[2]) {
      const agent = state.agents.get(parts[2])
      if (!agent) return error(404, 'AGENT_NOT_FOUND')
      if (method === 'GET') return json(200, agent)
      if (method === 'PATCH') return json(200, Object.assign(agent, (body as { disabled?: boolean }).disabled === false ? { disabled_at: null } : {}))
    }
    if (method === 'GET' && path === '/v1/tokens') {
      const agent = url.searchParams.get('agent')
      return json(200, { tokens: state.tokens.filter((item) => item.agent === agent).map((item) => ({ id: item.id, kind: item.kind, agent: item.agent, scopes: item.scopes, status: item.status, expires_at: item.expires_at })), next_cursor: null })
    }
    if (method === 'POST' && path === '/v1/tokens') {
      const id = `tk_agent${++seq}`
      const issued: FakeToken = { id, secret: `eng.${id}.segredo`, kind: 'agent', agent: String(body?.agent), scopes: (body?.scopes as string[]) ?? [], status: 'active', expires_at: null }
      state.tokens.push(issued)
      const { secret, ...rest } = issued
      return json(201, { token: rest, secret })
    }
    if (method === 'POST' && parts[1] === 'tokens' && parts[3] === 'revoke') {
      const found = state.tokens.find((item) => item.id === parts[2])
      if (found) found.status = 'revoked'
      return json(200, found ?? null)
    }
    if (parts[1] === 'apps' && parts[2] === 'zaturno') {
      if (method === 'GET' && parts.length === 3) return json(200, { id: 'app_1', slug: 'zaturno', webhook: state.webhook })
      if (method === 'PUT' && parts[3] === 'webhook') {
        state.webhook = { url: String(body?.url), secret: { configured: Boolean(body?.secret), updated_at: now() } }
        return json(200, { id: 'app_1', slug: 'zaturno', webhook: state.webhook })
      }
    }
    return error(405, 'METHOD_NOT_ALLOWED', `${method} ${path} fora do contrato do fake`)
  }

  const fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    if (state.down) throw new TypeError('fetch failed')
    if (state.delayMs) await new Promise((resolve) => setTimeout(resolve, state.delayMs))
    const url = new URL(String(input))
    const headers = new Headers(init.headers ?? {})
    const method = (init.method ?? 'GET').toUpperCase()
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null
    state.requests.push({ method, path: url.pathname + url.search, body, headers: Object.fromEntries(headers.entries()) })
    return handle(method, url, headers, body)
  }

  /** Atalho dos testes: emite o token do agente e assina os alvos padrão (como depois da configuração automática). */
  function provisionAgent(): string {
    const id = 'tk_agent_ok'
    const secret = `eng.${id}.segredo`
    state.tokens.push({ id, secret, kind: 'agent', agent: AGENT_SLUG, scopes: ['read', 'write', 'delete'], status: 'active', expires_at: null })
    state.subscriptions.push({ id: 'sub_global', agent: AGENT_SLUG, target: 'zaturno/vendedor/global', mode: 'inject' }, { id: 'sub_prefix', agent: AGENT_SLUG, target: 'zaturno/empresas/*', mode: 'inject' })
    state.channels.set('zaturno/vendedor/global', { slug: 'zaturno/vendedor/global', name: 'Agente Atendente · global', description: null, archived_at: null })
    return secret
  }

  /** Cria um canal diretamente (como se tivesse sido criado antes). */
  function addChannel(slug: string) {
    state.channels.set(slug, { slug, name: slug, description: null, archived_at: null })
  }

  /** Grava uma memória direto no estado (sem token), criando o canal se preciso. */
  function seedMemory(channel: string, text: string): string {
    if (!state.channels.has(channel)) addChannel(channel)
    const at = now()
    const id = `m_${(++seq).toString().padStart(6, '0')}`
    state.memories.set(id, { id, channel, channel_id: `ch_${channel}`, title: firstSentence(text), title_state: 'pending', text, category: 'PROJECT_RULES', status: 'active', version: 1, key: null, origin: null, last_origin: null, author: { app: 'zaturno', app_id: 'app_1', agent: AGENT_SLUG, agent_id: 'ag_1' }, created_at: at, updated_at: at, archived_at: null })
    return id
  }

  return { state, fetch, provisionAgent, addChannel, seedMemory }
}

export type FakeEngramind = ReturnType<typeof createFakeEngramind>

// ── Coleções do Mongo em memória (models do Engramind) ──────────────────────

type Doc = Record<string, unknown> & { _id: string }

function setPath(doc: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.')
  let target = doc
  for (const key of keys.slice(0, -1)) target = (target[key] ??= {}) as Record<string, unknown>
  target[keys.at(-1)!] = value
}

function apply(doc: Record<string, unknown>, update: Record<string, Record<string, unknown>>, inserting: boolean) {
  for (const [key, value] of Object.entries(update.$set ?? {})) setPath(doc, key, value)
  if (inserting) for (const [key, value] of Object.entries(update.$setOnInsert ?? {})) setPath(doc, key, value)
  for (const [key, value] of Object.entries(update.$inc ?? {})) setPath(doc, key, ((doc[key] as number) ?? 0) + (value as number))
  for (const [key, value] of Object.entries(update.$pull ?? {})) {
    if (Array.isArray(doc[key])) doc[key] = (doc[key] as Doc[]).filter((item) => !matchesFilter(item, value as Record<string, unknown>))
  }
  doc.updatedAt = new Date(Date.now() + Math.random())
}

/** Modelo Mongoose mínimo em memória: `findById`, `findOne`, `find`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, `countDocuments`, `create`. */
export function memoryCollection() {
  const rows: Doc[] = []
  const chain = (value: () => unknown) => {
    let sortSpec: Record<string, 1 | -1> = {}
    let limitN = Infinity
    const query = {
      select: () => query,
      sort: (spec: Record<string, 1 | -1>) => ((sortSpec = spec), query),
      limit: (n: number) => ((limitN = n), query),
      lean: async () => {
        const result = value()
        if (!Array.isArray(result)) return result ? structuredClone(result) : null
        return sortDocs(result as Doc[], sortSpec).slice(0, limitN).map((row) => structuredClone(row))
      },
    }
    return query
  }
  return {
    rows,
    findById: (id: string) => chain(() => rows.find((row) => row._id === id) ?? null),
    findOne: (filter: Record<string, unknown>) => chain(() => rows.find((row) => matchesFilter(row, filter)) ?? null),
    find: (filter: Record<string, unknown> = {}) => chain(() => rows.filter((row) => matchesFilter(row, filter))),
    async updateOne(filter: Record<string, unknown>, update: Record<string, Record<string, unknown>>, options: { upsert?: boolean } = {}) {
      const row = rows.find((item) => matchesFilter(item, filter))
      if (row) {
        apply(row, update, false)
        return { matchedCount: 1, modifiedCount: 1 }
      }
      if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
      const created: Doc = { _id: String(filter._id), createdAt: new Date() }
      apply(created, update, true)
      rows.push(created)
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 }
    },
    async updateMany(filter: Record<string, unknown>, update: Record<string, Record<string, unknown>>) {
      const matched = rows.filter((row) => matchesFilter(row, filter))
      for (const row of matched) apply(row, update, false)
      return { matchedCount: matched.length }
    },
    async deleteOne(filter: Record<string, unknown>) {
      const index = rows.findIndex((row) => matchesFilter(row, filter))
      if (index >= 0) rows.splice(index, 1)
      return { deletedCount: index >= 0 ? 1 : 0 }
    },
    async deleteMany(filter: Record<string, unknown> = {}) {
      const before = rows.length
      for (let index = rows.length - 1; index >= 0; index--) if (matchesFilter(rows[index]!, filter)) rows.splice(index, 1)
      return { deletedCount: before - rows.length }
    },
    async countDocuments(filter: Record<string, unknown> = {}) {
      return rows.filter((row) => matchesFilter(row, filter)).length
    },
    async create(doc: Doc) {
      if (rows.some((row) => row._id === doc._id)) throw Object.assign(new Error('duplicate key'), { code: 11000 })
      rows.push({ ...doc })
      return doc
    },
  }
}
