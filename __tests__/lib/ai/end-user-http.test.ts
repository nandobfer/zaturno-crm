import { createHash } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-84 de ponta a ponta com a biblioteca real (`prepareModel` → provedor customizado OpenAI compatible) e o HTTP
 * simulado: o corpo enviado leva o SHA-256 da empresa no campo configurado, a reserva sem empresa, nada com o
 * identificador desligado, e a recusa do provedor que ecoa o hash não chega aos logs nem ao erro entregue.
 */

const mocks = vi.hoisted(() => ({ logs: [] as unknown[], usage: vi.fn() }))

vi.mock('@/lib/ai/runtime', () => ({ iaReady: async () => undefined }))
vi.mock('@/lib/ai/usage', () => ({ recordAiUsage: mocks.usage }))
vi.mock('@/lib/ai/pricing/record', () => ({ callCostFields: vi.fn(async () => ({})) }))
vi.mock('@/lib/logger', () => {
  const push = (level: string) => (obj: unknown, msg?: string) => void mocks.logs.push({ level, obj, msg })
  return { loggerFor: () => ({ info: push('info'), warn: push('warn'), error: push('error'), debug: push('debug') }) }
})

import { createTestRuntime } from '@nandobfer/integracoes/testing'
import { configureIaServer } from '@nandobfer/integracoes/ia/server'
import { invalidateCustomProviders } from '@nandobfer/integracoes/modules/integrations/ia/custom/server'
import { generateAi } from '@/lib/ai/generate'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const COMPANY_A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const COMPANY_B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const FALLBACK = '11111111-2222-4333-8444-555555555555'

type ProviderDoc = { slug: string; name: string; baseUrl: string; manualModels: unknown[]; extraBodyJson: string | null; endUserId: { enabled: boolean; field: string }; fallbackEndUserId?: string; createdAt: Date; updatedAt: Date }
const state = { doc: null as unknown as ProviderDoc, bodies: [] as Array<Record<string, unknown>>, respond: null as null | ((body: Record<string, unknown>) => Response) }

const chain = <T,>(value: () => T) => ({ sort: () => chain(value), lean: async () => value() })
const AiCustomProvider = {
  find: () => chain(() => [state.doc]),
  findOne: () => chain(() => state.doc),
  updateOne: async (filter: { fallbackEndUserId?: unknown }, update: { $set: { fallbackEndUserId: string } }) => {
    if (filter.fallbackEndUserId && state.doc.fallbackEndUserId) return
    state.doc.fallbackEndUserId = update.$set.fallbackEndUserId
  },
}

const completion = (text: string) =>
  new Response(JSON.stringify({ id: 'c1', object: 'chat.completion', created: 1, model: 'kado-1', choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } }), { status: 200, headers: { 'content-type': 'application/json' } })

beforeAll(() => {
  createTestRuntime({ integrations: [], overrides: { logger: { info: (o: unknown, m?: string) => void mocks.logs.push({ o, m }), warn: (o: unknown, m?: string) => void mocks.logs.push({ o, m }), error: (o: unknown, m?: string) => void mocks.logs.push({ o, m }), debug: () => undefined } } as never })
  configureIaServer({ models: { AiCustomProvider } } as never)
  vi.stubGlobal('fetch', async (_url: string, init: { body?: string }) => {
    const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>
    state.bodies.push(body)
    return state.respond ? state.respond(body) : completion('ok')
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
  configureIaServer({})
})

beforeEach(() => {
  mocks.logs = []
  state.bodies = []
  state.respond = null
  // Cadastro relido a cada caso (a biblioteca guarda a lista por 10 s).
  invalidateCustomProviders()
  state.doc = { slug: 'kado', name: 'Kado', baseUrl: 'https://api.kado.test/v1', manualModels: [{ id: 'kado-1' }], extraBodyJson: null, endUserId: { enabled: true, field: 'safety_identifier' }, fallbackEndUserId: FALLBACK, createdAt: new Date(0), updatedAt: new Date(0) }
})

const generate = (companyId?: string | null) => generateAi({ provider: 'custom-kado', model: 'kado-1', instructions: 'x', prompt: 'y', usage: { feature: 'summary', ...(companyId !== undefined ? { companyId } : {}) } })

describe('usuário final no corpo do provedor customizado (biblioteca real)', () => {
  it('a mesma empresa manda sempre o SHA-256 dela; outra empresa, outro valor', async () => {
    expect(await generate(COMPANY_A)).toMatchObject({ ok: true, text: 'ok' })
    await generate(COMPANY_A)
    await generate(COMPANY_B)
    expect(state.bodies.map((body) => body.safety_identifier)).toEqual([sha256(COMPANY_A), sha256(COMPANY_A), sha256(COMPANY_B)])
    expect(JSON.stringify(state.bodies)).not.toContain(COMPANY_A)
  })

  it('sem empresa, vale o id de reserva do provedor', async () => {
    expect(await generate(null)).toMatchObject({ ok: true })
    expect(state.bodies[0]!.safety_identifier).toBe(sha256(FALLBACK))
  })

  it('identificador desligado: o campo não vai', async () => {
    state.doc.endUserId = { enabled: false, field: 'safety_identifier' }
    expect(await generate(COMPANY_A)).toMatchObject({ ok: true })
    expect('safety_identifier' in state.bodies[0]!).toBe(false)
  })

  it('recusa do provedor que ecoa o hash no corpo e nos cabeçalhos: o hash não chega aos logs nem ao erro', async () => {
    const hash = sha256(COMPANY_A)
    state.respond = () => new Response(JSON.stringify({ error: { message: `safety_identifier ${hash} recusado` } }), { status: 400, headers: { 'content-type': 'application/json', 'x-echo': hash, 'retry-after': hash } })
    const result = await generate(COMPANY_A)
    expect(result.ok).toBe(false)
    expect(state.bodies[0]!.safety_identifier).toBe(hash)
    expect(JSON.stringify(result)).not.toContain(hash)
    expect(JSON.stringify(mocks.logs)).not.toContain(hash)
    expect(JSON.stringify(mocks.usage.mock.calls)).not.toContain(hash)
  })
})
