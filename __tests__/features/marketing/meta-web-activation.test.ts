import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ login: null as string | null, doc: {} as Record<string, unknown>, beforeWrite: null as (() => void) | null, requireCompany: vi.fn(), staged: [] as Record<string, unknown>[], auditDown: false, trail: vi.fn() }))
type Where = Record<string, unknown>
const change = vi.hoisted(() => (where: Where, update: { $set: object; $inc?: { revisao: number } }) => {
  const pending = mocks.doc.confirmacaoAtivacao as { hash: string; revisao: number; expiraEm: Date } | null
  // O prazo vale pelo relógio do banco, quando a gravação chega a ele.
  mocks.beforeWrite?.()
  const timed = JSON.stringify(where.$expr) === JSON.stringify({ $gt: ['$confirmacaoAtivacao.expiraEm', '$$NOW'] })
  const matches = String(where._id) === String(mocks.doc._id) && (!('revisao' in where) || where.revisao === mocks.doc.revisao) && (!('confirmacaoAtivacao.hash' in where) || (where['confirmacaoAtivacao.hash'] === pending?.hash && where['confirmacaoAtivacao.revisao'] === pending?.revisao)) && (!('confirmacaoAtivacao.hash' in where) || (timed && pending !== null && pending.expiraEm.getTime() > Date.now()))
  if (matches) mocks.doc = { ...mocks.doc, ...update.$set, revisao: (mocks.doc.revisao as number) + (update.$inc?.revisao ?? 0) }
  return matches
})
vi.mock('@/auth', () => ({ auth: async () => ({ user: { id: 'a1', sessionVersion: 1, ...(mocks.login ? { loginId: mocks.login } : {}) } }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn(), auditEntry: (input: object) => input }))
// Desfaz o vínculo e a auditoria juntos, como a transação do banco.
vi.mock('@/lib/db/transaction', () => ({
  inTransaction: async (run: (session: unknown) => unknown) => {
    const [doc, staged] = [mocks.doc, [...mocks.staged]]
    try {
      return await run(undefined)
    } catch (error) {
      if (mocks.auditDown) [mocks.doc, mocks.staged] = [doc, staged]
      throw error
    }
  },
}))
vi.mock('@/lib/db/models/MarketingSettings', () => ({ MarketingSettings: { updateOne: vi.fn() } }))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: mocks.trail } }))
vi.mock('@/lib/db/models/MarketingActivationAudit', () => ({
  MarketingActivationAudit: {
    create: async ([row]: Record<string, unknown>[]) => {
      if (mocks.auditDown) throw new Error('auditoria indisponível')
      mocks.staged.push({ _id: `a${mocks.staged.length}`, ...row })
    },
    find: () => ({ sort: () => ({ limit: () => ({ lean: async () => mocks.staged.filter((row) => row.copiadaEm === null) }) }) }),
    updateOne: async ({ _id }: Where, update: { $set: object }) => { Object.assign(mocks.staged.find((row) => row._id === _id)!, update.$set) },
  },
}))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/auth/server', async () => ({ ...(await vi.importActual<object>('@/lib/auth/errors')), requireCompany: mocks.requireCompany, getAuthContext: vi.fn() }))
vi.mock('@/lib/db/models/MarketingEventDefinition', () => ({ MarketingEventDefinition: { find: () => ({ sort: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/db/models/MarketingMetaWebConnection', () => ({
  MarketingMetaWebConnection: {
    find: () => ({ sort: () => ({ lean: async () => [mocks.doc] }) }),
    findOne: (where: Where) => ({ lean: async () => (String(where._id) === String(mocks.doc._id) ? mocks.doc : null) }),
    updateOne: async (where: Where, update: { $set: object }) => ({ matchedCount: change(where, update) ? 1 : 0 }),
    findOneAndUpdate: (where: Where, update: { $set: object }) => ({ lean: async () => (change(where, update) ? mocks.doc : null) }),
  },
}))
vi.mock('@/lib/db/models/MarketingSite', () => ({ MarketingSite: { find: () => ({ sort: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanConfigureMarketing: vi.fn(), assertCanManageSends: vi.fn(), assertCanReadSettings: vi.fn() }))
vi.mock('@/features/marketing/services/events', () => ({ publishMarketingUpdated: vi.fn() }))
vi.mock('@/features/marketing/services/settings-service', () => ({ marketingPlanAvailability: vi.fn() }))
vi.mock('@/features/marketing/conversions/services/availability', () => ({ marketingAvailability: async () => ({ impedimento: null, finalidades: ['atribuicao', 'compartilhamento'] }) }))

vi.mock('@/features/marketing/conversions/services/meta-departure', () => ({ awaitDepartures: vi.fn() }))

import * as activate from '@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/activate/route'
import * as confirmation from '@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/activate/confirmation/route'
import { flushActivationAudits } from '@/features/marketing/conversions/services/activation-audit'
import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { companyCtx } from '../../helpers/auth'

/** Confirmação de ativar a Meta Ads (ZC-99) pelas rotas reais: vale uma vez, para este login, este vínculo e esta revisão. */

const MINUTE = 60_000
const now = new Date('2026-12-31T12:00:00Z')
type Handler = (req: NextRequest, context: { params: Promise<{ slug: string; connectionId: string }> }) => Promise<Response>
async function post(handler: unknown, body: object, login: string | null = 'login-1') {
  mocks.login = login
  const req = new NextRequest('http://x/api/acme', { method: 'POST', headers: { origin: 'http://x', 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const response = await (handler as Handler)(req, { params: Promise.resolve({ slug: 'acme', connectionId: String(mocks.doc._id) }) })
  return { status: response.status, text: await response.text() }
}
const confirm = async (login = 'login-1', revisao = 4) => (JSON.parse((await post(confirmation.POST, { revisao }, login)).text) as { data: { confirmacao: string } }).data.confirmacao
const REFUSED = expect.stringContaining('ACTIVATION_NOT_CONFIRMED')
const connection = () => ({
  _id: new Types.ObjectId(), companyId: new Types.ObjectId(), nome: 'Matriz', contaAnuncios: '55555', empresaMetaId: '88888', datasetId: '77777', siteIds: [], pixel: { modo: 'ausente', pixelId: null }, credencial: {}, credencialEm: now, modo: 'simulacao', ativadaEm: null, atencao: null,
  verificacao: { em: now, aprovada: true, itens: [] }, ultimoTeste: null, mapeamentos: [{ eventoMeta: 'Purchase', definitionId: new Types.ObjectId(), desde: now, ate: null }], confirmacaoAtivacao: null, revisao: 4, updatedAt: now,
})

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] })
  mocks.doc = connection()
  mocks.beforeWrite = null
  mocks.staged = []
  mocks.auditDown = false
  mocks.trail.mockReset().mockResolvedValue({})
  mocks.requireCompany.mockResolvedValue({ ...companyCtx(['diretoria']), can: () => true })
})

describe('confirmação da ativação', () => {
  it('outro navegador da mesma conta não usa a confirmação; quem confirmou ativa', async () => {
    const confirmacao = await confirm('login-1')
    expect(await post(activate.POST, { revisao: 4, confirmacao }, 'login-2')).toEqual({ status: 403, text: REFUSED })
    expect(mocks.doc.modo).toBe('simulacao')
    expect((await post(activate.POST, { revisao: 4, confirmacao }, 'login-1')).status).toBe(200)
    expect(mocks.doc).toMatchObject({ modo: 'transmissao', confirmacaoAtivacao: null, revisao: 5 })
  })

  it('serve uma vez só, mesmo que o vínculo volte à mesma revisão ou já esteja ativo', async () => {
    const confirmacao = await confirm()
    await post(activate.POST, { revisao: 4, confirmacao })
    mocks.doc = { ...mocks.doc, modo: 'pausado', revisao: 4 }
    expect(await post(activate.POST, { revisao: 4, confirmacao })).toEqual({ status: 403, text: REFUSED })
    expect(mocks.doc.modo).toBe('pausado')
    mocks.doc = { ...mocks.doc, modo: 'transmissao' }
    const repeated = await confirm()
    expect((await post(activate.POST, { revisao: 4, confirmacao: repeated })).status).toBe(200)
    expect(await post(activate.POST, { revisao: 4, confirmacao: repeated })).toEqual({ status: 403, text: REFUSED })
  })

  it('dois pedidos ao mesmo tempo com a mesma confirmação: só um ativa', async () => {
    const confirmacao = await confirm()
    const statuses = (await Promise.all([1, 2].map(() => post(activate.POST, { revisao: 4, confirmacao })))).map((item) => item.status).sort()
    expect(statuses[0]).toBe(200)
    expect(statuses[1]).toBeGreaterThanOrEqual(403)
    expect(mocks.doc.revisao).toBe(5)
  })

  it.each(['simulacao', 'transmissao'])('vence a caminho do banco, com o vínculo em %s: a gravação não a consome', async (modo) => {
    mocks.doc = { ...mocks.doc, modo }
    const confirmacao = await confirm()
    vi.setSystemTime(now.getTime() + 5 * MINUTE - 1)
    mocks.beforeWrite = () => vi.setSystemTime(now.getTime() + 5 * MINUTE)
    expect(await post(activate.POST, { revisao: 4, confirmacao })).toEqual({ status: 403, text: REFUSED })
    expect(mocks.doc).toMatchObject({ modo, revisao: 4, confirmacaoAtivacao: { revisao: 4 } })
  })

  it('vínculo já ativo: de dois pedidos ao mesmo tempo, só um usa a confirmação', async () => {
    mocks.doc = { ...mocks.doc, modo: 'transmissao', ativadaEm: now }
    const confirmacao = await confirm()
    const answers = await Promise.all([1, 2].map(() => post(activate.POST, { revisao: 4, confirmacao })))
    expect(answers.map((item) => item.status).sort()).toEqual([200, 403])
    expect(answers.find((item) => item.status === 403)!.text).toEqual(REFUSED)
    expect(mocks.doc).toMatchObject({ modo: 'transmissao', confirmacaoAtivacao: null, revisao: 4 })
  })

  it('ausente, inventada, substituída, vencida ou de outra revisão não ativa', async () => {
    const old = await confirm()
    const current = await confirm()
    for (const confirmacao of [undefined, 'inventada', old]) expect((await post(activate.POST, { revisao: 4, confirmacao })).status).toBe(403)
    expect((await post(activate.POST, { revisao: 5, confirmacao: current })).status).toBe(403)
    vi.setSystemTime(now.getTime() + 5 * MINUTE)
    expect((await post(activate.POST, { revisao: 4, confirmacao: current })).status).toBe(403)
    expect((await post(confirmation.POST, { revisao: 3 })).status).toBe(409)
    expect(mocks.doc.modo).toBe('simulacao')
  })

  it('o vínculo guarda só o resumo; sessão antiga, sem identidade, pede novo login', async () => {
    const confirmacao = await confirm()
    expect(JSON.stringify(mocks.doc)).not.toContain(confirmacao)
    expect(await post(confirmation.POST, { revisao: 4 }, null)).toEqual({ status: 403, text: expect.stringContaining('SESSION_RENEWAL_REQUIRED') })
  })

  it('sem a auditoria gravada não ativa, e a confirmação continua valendo', async () => {
    const confirmacao = await confirm()
    mocks.auditDown = true
    expect((await post(activate.POST, { revisao: 4, confirmacao })).status).toBe(500)
    expect(mocks.doc).toMatchObject({ modo: 'simulacao', revisao: 4, confirmacaoAtivacao: { revisao: 4 } })
    mocks.auditDown = false
    expect((await post(activate.POST, { revisao: 4, confirmacao })).status).toBe(200)
    expect(mocks.staged).toMatchObject([{ conexaoId: mocks.doc._id, revisao: 5, acao: 'ativacao', evento: { depois: { operacao: 'ativacao', modo: 'transmissao' } } }])
  })

  it('a trilha geral fora do ar não perde o registro: ele espera a rotina', async () => {
    mocks.trail.mockRejectedValue(new Error('fora do ar'))
    expect((await post(activate.POST, { revisao: 4, confirmacao: await confirm() })).status).toBe(200)
    expect(mocks.staged).toMatchObject([{ copiadaEm: null }])
    mocks.trail.mockResolvedValue({})
    await flushActivationAudits()
    expect(mocks.trail).toHaveBeenLastCalledWith(expect.objectContaining({ _id: 'a0', entidade: expect.any(String) }))
    expect(mocks.staged).toMatchObject([{ copiadaEm: now }])
  })

  it('a ferramenta segue com a confirmação dela', async () => {
    const response = await runWithTokenPrincipal({ authId: 'a', userId: 'u', tokenId: 't', prefixo: 'p' }, () => post(activate.POST, { revisao: 4 }))
    expect(response.status).toBe(200)
  })
})
