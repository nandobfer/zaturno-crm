import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** Limite de uso, empresa padrão e registro de chamadas do MCP (ZC-19), sem banco real. */

const mocks = vi.hoisted(() => ({
  buckets: new Map<string, number>(),
  companies: [] as Array<{ _id: string; slug: string; nome: string }>,
  created: [] as Array<Record<string, unknown>>,
  logInfo: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/McpRateBucket', () => ({
  McpRateBucket: {
    findOneAndUpdate: (filter: { tokenId: Types.ObjectId; janela: Date }) => {
      const key = `${String(filter.tokenId)}|${filter.janela.toISOString()}`
      mocks.buckets.set(key, (mocks.buckets.get(key) ?? 0) + 1)
      return { lean: async () => ({ total: mocks.buckets.get(key) }) }
    },
  },
}))
vi.mock('@/lib/db/models/Company', () => ({
  Company: { find: () => ({ select: () => ({ sort: () => ({ lean: async () => mocks.companies }) }) }) },
}))
vi.mock('@/lib/db/models/McpCallLog', () => ({ McpCallLog: { create: async (doc: Record<string, unknown>) => mocks.created.push(doc) } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: mocks.logInfo, error: vi.fn() }) }))

import { consumeRateLimit, rateWindowStart } from '@/features/mcp/server/rate-limit'
import { resolveToolCompanySlug } from '@/features/mcp/server/company-resolver'
import { recordMcpCall } from '@/features/mcp/server/call-log'
import { buildAuthContext } from '@/lib/auth/context'
import { makeUser, vinculo, IDS } from '../../helpers/auth'

const TOKEN = 'dddddddddddddddddddddddd'
const A = { _id: IDS.companyA, slug: 'acme', nome: 'Acme' }
const B = { _id: IDS.companyB, slug: 'beta', nome: 'Beta' }
const ownerOf = (ultimaEmpresaId: string | null = null, empresas = [vinculo(IDS.companyA), vinculo(IDS.companyB)]) => buildAuthContext(makeUser(['vendedor'], empresas, { ultimaEmpresaId }))

beforeEach(() => {
  mocks.buckets.clear()
  mocks.created.length = 0
  mocks.companies = [A, B]
  mocks.logInfo.mockClear()
})

describe('limite de uso por token (janela fixa de 1 minuto)', () => {
  it('libera até o limite, recusa a seguinte e informa a espera até a próxima janela', async () => {
    const now = new Date('2026-11-22T12:00:20Z')
    for (let call = 1; call <= 3; call++) expect((await consumeRateLimit(TOKEN, now, 3)).allowed).toBe(true)
    expect(await consumeRateLimit(TOKEN, now, 3)).toEqual({ allowed: false, retryAfterSeconds: 40 })
  })

  it('a janela seguinte começa zerada; outro token não divide o contador', async () => {
    const now = new Date('2026-11-22T12:00:59Z')
    for (let call = 0; call < 2; call++) await consumeRateLimit(TOKEN, now, 2)
    expect((await consumeRateLimit(TOKEN, now, 2)).allowed).toBe(false)
    expect((await consumeRateLimit('eeeeeeeeeeeeeeeeeeeeeeee', now, 2)).allowed).toBe(true)
    expect((await consumeRateLimit(TOKEN, new Date('2026-11-22T12:01:00Z'), 2)).allowed).toBe(true)
  })

  it('a janela é o início do minuto', () => {
    expect(rateWindowStart(new Date('2026-11-22T12:34:56.789Z')).toISOString()).toBe('2026-11-22T12:34:00.000Z')
  })
})

describe('empresa padrão da ferramenta', () => {
  it('informada: usa o slug informado (a rota repete a resolução e dá a 404 genérica fora do acesso)', async () => {
    expect(await resolveToolCompanySlug(ownerOf(), ' Outra ')).toBe('outra')
  })

  it('sem empresa: a última acessada, se ainda acessível', async () => {
    expect(await resolveToolCompanySlug(ownerOf(IDS.companyB), undefined)).toBe('beta')
  })

  it('última empresa sem acesso e uma única acessível: a única', async () => {
    mocks.companies = [A]
    expect(await resolveToolCompanySlug(ownerOf('cccccccccccccccccccccccc', [vinculo(IDS.companyA)]), undefined)).toBe('acme')
  })

  it('várias e nenhuma escolhida: pede o slug listando as disponíveis', async () => {
    await expect(resolveToolCompanySlug(ownerOf(), undefined)).rejects.toMatchObject({ code: 'COMPANY_REQUIRED', message: expect.stringContaining('acme (Acme), beta (Beta)') })
  })

  it('nenhuma empresa acessível: NO_COMPANY', async () => {
    await expect(resolveToolCompanySlug(ownerOf(null, []), undefined)).rejects.toMatchObject({ code: 'NO_COMPANY' })
  })
})

describe('registro das chamadas', () => {
  it('grava só ferramenta, empresa, resultado, status, código e duração — nunca argumentos nem resposta', async () => {
    const record = { tokenId: TOKEN, userId: IDS.user, companyId: IDS.companyA, ferramenta: 'clientes_listar', ok: true, status: 200, codigo: null, duracaoMs: 12 }
    await recordMcpCall({ ...record, ...({ argumentos: { busca: 'cpf 123' }, resposta: { items: [] } } as object) })
    const doc = mocks.created[0]!
    expect(Object.keys(doc).sort()).toEqual(['codigo', 'companyId', 'duracaoMs', 'em', 'ferramenta', 'ok', 'status', 'tokenId', 'userId'])
    expect(JSON.stringify(doc)).not.toContain('cpf 123')
    expect(JSON.stringify(mocks.logInfo.mock.calls)).not.toContain('cpf 123')
  })

  it('empresa que não é ObjectId vira null', async () => {
    await recordMcpCall({ tokenId: TOKEN, userId: IDS.user, companyId: 'acme', ferramenta: 'conta_resumo', ok: true, duracaoMs: 1 })
    expect(mocks.created[0]!.companyId).toBeNull()
  })
})
