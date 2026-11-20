import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  conversation: null as Record<string, unknown> | null,
  client: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  countDocuments: vi.fn(),
  conversationDistinct: vi.fn(),
  clientDistinct: vi.fn(),
  clientFind: vi.fn(),
  setClientSeller: vi.fn(),
  reassignOpenLeads: vi.fn(),
  evaluate: vi.fn(),
  recordConversationEvent: vi.fn(),
  publishConversationOwnership: vi.fn(),
  recordAudit: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

/** O filtro de escopo esconde o Bolsão (`bolsaoDesde: null`) de quem não tem a permissão. */
const visible = (filter: Record<string, unknown>) => !(filter.bolsaoDesde === null && mocks.conversation?.bolsaoDesde)

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), AcaoAuditoria: {}, logAuditAction: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['555555555555555555555555', 'Bruno']])) }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: (filter: Record<string, unknown>) => chain(() => (visible(filter) ? mocks.conversation : null)),
    findById: () => chain(() => mocks.conversation),
    findOneAndUpdate: (...args: unknown[]) => chain(() => mocks.findOneAndUpdate(...args)),
    updateOne: vi.fn(),
    countDocuments: mocks.countDocuments,
    distinct: mocks.conversationDistinct,
  },
}))
vi.mock('@/lib/db/models/Client', () => ({
  Client: { findOne: () => chain(() => mocks.client), find: (...args: unknown[]) => chain(() => mocks.clientFind(...args)), distinct: mocks.clientDistinct },
}))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishToConversation: vi.fn(),
  publishConversationOwnership: mocks.publishConversationOwnership,
  recordConversationEvent: mocks.recordConversationEvent,
}))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: mocks.setClientSeller, reassignOpenLeads: mocks.reassignOpenLeads }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onConversationTaken: vi.fn() }))
vi.mock('@/features/conversations/services/conversation-assignment', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/conversations/services/conversation-assignment')>()),
  evaluateConversationOwner: mocks.evaluate,
}))

import { releaseConversation, takeConversation } from '@/features/conversations/services/conversation-service'
import { conversationScopeFilter } from '@/features/conversations/services/conversation-access'
import { countBolsao, listConversations } from '@/features/conversations/services/conversation-query'
import { GET as countRoute } from '@/app/api/[slug]/conversations/bolsao/route'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { AuthorizationError } from '@/lib/auth/errors'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, sellerWithBolsaoCtx, vinculo } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const OTHER = '555555555555555555555555'
const OLD_SELLER = '444444444444444444444444'

/** Vendedor sem `conversations.bolsao` (perfil personalizado). */
function sellerWithoutBolsao() {
  const role = makeRoleRow('vendedor', { permissoes: getBootstrapRolePermissions('vendedor').filter((key) => key !== 'conversations.bolsao') })
  return buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [role] })), makeCompany())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversationDistinct.mockResolvedValue([])
  mocks.clientDistinct.mockResolvedValue([])
  mocks.conversation = {
    _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1,
    responsavelId: null, bolsaoDesde: new Date('2026-10-01'), bolsaoMotivo: 'inativo', naoLidas: [{ userId: null, total: 3 }],
  }
  mocks.client = { _id: 'cl1', vendedorId: OLD_SELLER }
  mocks.findOneAndUpdate.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => ({ ...mocks.conversation, ...update.$set }))
})

describe('assumir conversa do Bolsão', () => {
  it('limpa o Bolsão, troca o vendedor da carteira e o lead em andamento para quem assumiu, com auditoria', async () => {
    await takeConversation(sellerWithBolsaoCtx(), CONV)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ responsavelId: null })
    expect(update.$set).toMatchObject({ bolsaoDesde: null, bolsaoMotivo: null })
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, 'cl1', IDS.user, expect.objectContaining({ userId: IDS.user }), 'bolsao')
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(IDS.companyA, { clientId: 'cl1', contactId: 'ct1' }, IDS.user, expect.anything())
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'assumida', dados: { doBolsao: true, motivo: 'inativo' } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: expect.objectContaining({ vendedorId: OLD_SELLER, bolsao: true }), depois: expect.objectContaining({ vendedorId: IDS.user }) }))
    expect(mocks.publishConversationOwnership).toHaveBeenCalledWith(expect.objectContaining({ bolsaoDesde: null }), 'conversation-taken')
  })

  it('concorrência: o segundo recebe 409 ALREADY_TAKEN com o nome de quem assumiu e nada muda na carteira', async () => {
    mocks.findOneAndUpdate.mockImplementationOnce(() => {
      mocks.conversation = { ...mocks.conversation, responsavelId: OTHER }
      return null
    })
    await expect(takeConversation(sellerWithBolsaoCtx(), CONV)).rejects.toMatchObject({
      status: 409, code: 'ALREADY_TAKEN', message: 'Esta conversa já foi assumida por Bruno', details: { responsavelId: OTHER, responsavelNome: 'Bruno' },
    })
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
  })

  it('contato não identificado: assume sem mexer na carteira (não há cliente)', async () => {
    mocks.conversation = { ...mocks.conversation, clientId: null, bolsaoMotivo: 'nao_identificado' }
    await takeConversation(sellerWithBolsaoCtx(), CONV)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
  })

  it('conversa fora do Bolsão: assumir não altera carteira nem lead', async () => {
    mocks.conversation = { ...mocks.conversation, bolsaoDesde: null, bolsaoMotivo: null }
    await takeConversation(sellerWithBolsaoCtx(), CONV)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
  })

  it('sem conversations.bolsao a conversa do Bolsão não existe para o usuário (404)', async () => {
    await expect(takeConversation(sellerWithoutBolsao(), CONV)).rejects.toMatchObject({ status: 404 })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('devolver conversa', () => {
  beforeEach(() => {
    mocks.conversation = { ...mocks.conversation, responsavelId: IDS.user, bolsaoDesde: null, bolsaoMotivo: null }
  })

  it('o vendedor da carteira devolve: sai da carteira, o lead fica sem responsável e a regra manda ao Bolsão', async () => {
    mocks.client = { _id: 'cl1', vendedorId: IDS.user }
    await releaseConversation(sellerWithBolsaoCtx(), CONV)
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, 'cl1', null, expect.anything(), 'devolucao')
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(IDS.companyA, expect.objectContaining({ clientId: 'cl1' }), null, expect.anything())
    expect(mocks.evaluate).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: null }), { origem: 'devolucao' })
  })

  it('quem não é o vendedor da carteira devolve: carteira intacta e a regra decide (volta ao vendedor elegível ou Bolsão)', async () => {
    await releaseConversation(sellerWithBolsaoCtx(), CONV)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
    expect(mocks.evaluate).toHaveBeenCalledTimes(1)
  })
})

describe('visibilidade e contador do Bolsão', () => {
  it('sem a permissão, o escopo das conversas exclui o Bolsão; com ela, não', async () => {
    expect(await conversationScopeFilter(sellerWithoutBolsao())).toMatchObject({ bolsaoDesde: null })
    expect(await conversationScopeFilter(sellerWithBolsaoCtx())).not.toHaveProperty('bolsaoDesde')
  })

  it('o filtro "bolsao" exige a permissão', async () => {
    await expect(listConversations(sellerWithoutBolsao(), { filtro: 'bolsao', limit: 40 })).rejects.toMatchObject({ status: 403 })
  })

  it('o contador soma o escopo, o critério do Bolsão e as filiais filtradas', async () => {
    mocks.countDocuments.mockResolvedValue(12)
    expect(await countBolsao(companyCtx(['gerente'], [IDS.branch1, IDS.branch2]), { filial: [IDS.branch2] })).toEqual({ total: 12, cidades: [] })
    const [{ $and }] = mocks.countDocuments.mock.calls[0]!
    expect($and).toContainEqual({ responsavelId: null, bolsaoDesde: { $ne: null } })
    expect(JSON.stringify($and)).toContain(IDS.branch2)
  })

  it('empresa sem filtro de filial: conta sem restringir filial', async () => {
    mocks.countDocuments.mockResolvedValue(3)
    expect(await countBolsao(companyCtx(['admin'], []), {})).toEqual({ total: 3, cidades: [] })
    expect(mocks.countDocuments.mock.calls[0]![0].$and).toHaveLength(2)
  })

  it('GET /api/{slug}/conversations/bolsao: 404 para slug inexistente/sem acesso e 403 sem a permissão', async () => {
    const req = new NextRequest('http://x/api/acme/conversations/bolsao')
    const params = { params: Promise.resolve({ slug: 'acme' }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await countRoute(req, params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(sellerWithoutBolsao())
    expect((await countRoute(req, params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(sellerWithBolsaoCtx())
    mocks.countDocuments.mockResolvedValue(5)
    const res = await countRoute(req, params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ total: 5, cidades: [] })
  })

  it('filtro de cidade (issue #245): o contador conta só os clientes das cidades e traz as cidades do Bolsão', async () => {
    const CLIENT_A = 'c0000000000000000000000a'
    mocks.conversationDistinct.mockResolvedValue([CLIENT_A])
    mocks.clientDistinct.mockResolvedValue(['Toledo', 'cascavel', '', null, 'Toledo'])
    mocks.clientFind.mockReturnValue([{ _id: CLIENT_A }])
    mocks.countDocuments.mockResolvedValue(1)
    const result = await countBolsao(companyCtx(['admin'], []), { cidade: ['Toledo'] })
    // As opções não dependem do filtro de cidade (e não repetem nem trazem vazias).
    expect(result).toEqual({ total: 1, cidades: ['cascavel', 'Toledo'] })
    expect(mocks.clientFind.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA })
    expect(mocks.countDocuments.mock.calls[0]![0].$and).toContainEqual({ clientId: { $in: [CLIENT_A] } })
  })

  it('filtro de cidade (revisão do PR #248): espaço sobrando no cadastro casa; outra cidade e caracteres especiais não', async () => {
    mocks.clientFind.mockReturnValue([])
    await countBolsao(companyCtx(['admin'], []), { cidade: ['Toledo', 'Foz (PR)'] })
    const [toledo, foz] = mocks.clientFind.mock.calls[0]![0].cidade.$in as RegExp[]
    expect(['Toledo', ' Toledo', 'Toledo  '].every((city) => toledo!.test(city))).toBe(true)
    expect(toledo!.test('Toledo do Sul')).toBe(false)
    expect(foz!.test('Foz (PR) ')).toBe(true)
    expect(foz!.test('Foz PR')).toBe(false)
  })

  it('filtro de cidade na lista: só com o chip Bolsão; contato não identificado nunca casa', async () => {
    mocks.clientFind.mockReturnValue([])
    await listConversations(sellerWithBolsaoCtx(), { filtro: 'bolsao', cidade: ['Toledo'], limit: 40 }).catch(() => undefined)
    expect(mocks.clientFind).toHaveBeenCalledWith(expect.objectContaining({ cidade: { $in: [expect.any(RegExp)] } }))
    mocks.clientFind.mockClear()
    await listConversations(sellerWithBolsaoCtx(), { filtro: 'todas', cidade: ['Toledo'], limit: 40 }).catch(() => undefined)
    expect(mocks.clientFind).not.toHaveBeenCalledWith(expect.objectContaining({ cidade: expect.anything() }))
  })
})
