import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  conversations: [] as Array<Record<string, unknown>>,
  client: null as Record<string, unknown> | null,
  findOneAndUpdate: vi.fn(),
  updateOne: vi.fn(),
  setClientSeller: vi.fn(),
  reassignOpenLeads: vi.fn(),
  recordConversationEvent: vi.fn(),
  publishConversationOwnership: vi.fn(),
  publishConversationAssigned: vi.fn(),
  recordAudit: vi.fn(),
  scopes: new Map<string, null | 'global' | string[]>(),
  members: [] as Array<{ id: string; nome: string; email: string; filiais: string[] }>,
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(typeof value === 'function' ? (value as () => unknown)() : value) }
  return query
}

/** Casa o filtro de escopo (filial e Bolsão) com a conversa em memória. */
function matches(filter: Record<string, unknown>, conversation: Record<string, unknown>) {
  const filial = filter.filialId as { $in?: unknown[] } | undefined
  if (filial?.$in && !filial.$in.map((value) => (value === null ? null : String(value))).includes((conversation.filialId as string | null) ?? null)) return false
  if (filter.bolsaoDesde === null && conversation.bolsaoDesde) return false
  const id = filter._id as string | { $in: unknown[] } | undefined
  if (typeof id === 'string' && id !== conversation._id) return false
  if (id && typeof id === 'object' && !id.$in.map(String).includes(conversation._id as string)) return false
  return true
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(), AcaoAuditoria: {}, logAuditAction: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/user-display-names', () => ({
  userDisplayNames: vi.fn(async () => new Map([['555555555555555555555555', 'Bruno'], ['444444444444444444444444', 'Ana'], ['999999999999999999999999', 'Carlos']])),
}))
vi.mock('@/features/users/services/company-members', () => ({ listCompanyMembers: vi.fn(async () => mocks.members) }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    findOne: (filter: Record<string, unknown>) => chain(() => mocks.conversations.find((conversation) => matches(filter, conversation)) ?? null),
    find: (filter: Record<string, unknown>) => chain(() => mocks.conversations.filter((conversation) => matches(filter, conversation))),
    findOneAndUpdate: (...args: unknown[]) => chain(() => mocks.findOneAndUpdate(...args)),
    updateOne: mocks.updateOne,
  },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(() => mocks.client) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { findOne: () => chain(() => ({ nome: 'Maria' })) } }))
vi.mock('@/features/conversations/services/conversation-events', () => ({
  publishConversationUpdated: vi.fn(),
  publishConversationOwnership: mocks.publishConversationOwnership,
  publishConversationAssigned: mocks.publishConversationAssigned,
  recordConversationEvent: mocks.recordConversationEvent,
}))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: mocks.setClientSeller, reassignOpenLeads: mocks.reassignOpenLeads }))
vi.mock('@/features/sales-agent/services/session-service', () => ({ onConversationTaken: vi.fn() }))
vi.mock('@/features/conversations/services/seller-eligibility', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/conversations/services/seller-eligibility')>()),
  eligibleSellerScope: vi.fn(async (_companyId: string, userId: string) => mocks.scopes.get(userId) ?? null),
}))

import { assignOrTransferConversation, bulkAssignConversations, listAssignableSellers } from '@/features/conversations/services/conversation-transfer'
import { POST as assignRoute } from '@/app/api/[slug]/conversations/[id]/assign/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const CONV = 'c0000000000000000000000c'
const CONV2 = 'c0000000000000000000000d'
const ANA = '444444444444444444444444'
const BRUNO = '555555555555555555555555'
const ME = IDS.user

const conversation = (overrides: Record<string, unknown> = {}) => ({
  _id: CONV, companyId: IDS.companyA, contactId: 'ct1', clientId: 'cl1', filialId: IDS.branch1,
  responsavelId: null, bolsaoDesde: null, bolsaoMotivo: null, naoLidas: [{ userId: null, total: 2 }],
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.conversations = [conversation()]
  mocks.client = { _id: 'cl1', vendedorId: ANA }
  mocks.scopes = new Map([[BRUNO, [IDS.branch1]], [ANA, [IDS.branch1]]])
  mocks.setClientSeller.mockResolvedValue(true)
  mocks.reassignOpenLeads.mockResolvedValue(1)
  mocks.findOneAndUpdate.mockImplementation((filter: { _id: string }, update: { $set: Record<string, unknown> }) => ({ ...mocks.conversations.find((item) => item._id === filter._id), ...update.$set }))
})

describe('atribuir conversa (sem responsável)', () => {
  it('da fila: o escolhido vira responsável da conversa e dos leads; a carteira não muda', async () => {
    const result = await assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)
    expect(result).toEqual({ resultado: 'atribuida', responsavelId: BRUNO, responsavelNome: 'Bruno' })
    const [filter] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ responsavelId: null, bolsaoDesde: null })
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(IDS.companyA, { clientId: 'cl1', contactId: 'ct1' }, BRUNO, expect.objectContaining({ userId: ME }))
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'atribuida', userId: ME, dados: { responsavelId: BRUNO, responsavelNome: 'Bruno', doBolsao: false } }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Conversa', acao: 'ATRIBUIR', userId: ME, antes: expect.objectContaining({ responsavelId: null }), depois: expect.objectContaining({ responsavelId: BRUNO, leadsReatribuidos: 1 }) }))
    expect(mocks.publishConversationOwnership).toHaveBeenCalledWith(expect.objectContaining({ responsavelId: expect.anything() }), 'conversation-taken')
    expect(mocks.publishConversationAssigned).toHaveBeenCalledWith(expect.objectContaining({ acao: 'atribuida', paraUserId: BRUNO, deUserId: null, porNome: 'Carlos', contatoNome: 'Maria' }))
  })

  it('do Bolsão: o escolhido também vira o vendedor da carteira (origem atribuicao) e a conversa sai do Bolsão', async () => {
    mocks.conversations = [conversation({ bolsaoDesde: new Date('2026-10-01'), bolsaoMotivo: 'inativo' })]
    await assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)
    const [filter, update] = mocks.findOneAndUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ responsavelId: null, bolsaoDesde: { $ne: null } })
    expect(update.$set).toMatchObject({ bolsaoDesde: null, bolsaoMotivo: null })
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, 'cl1', BRUNO, expect.objectContaining({ userId: ME }), 'atribuicao')
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'atribuida', dados: expect.objectContaining({ doBolsao: true }) }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ antes: expect.objectContaining({ bolsao: true, vendedorId: ANA }), depois: expect.objectContaining({ vendedorId: BRUNO }) }))
  })

  it('do Bolsão sem cliente vinculado: só os leads do contato; a carteira não é tocada', async () => {
    mocks.conversations = [conversation({ clientId: null, bolsaoDesde: new Date(), bolsaoMotivo: 'nao_identificado' })]
    await assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(IDS.companyA, { clientId: null, contactId: 'ct1' }, BRUNO, expect.anything())
  })
})

describe('transferir conversa (com responsável)', () => {
  beforeEach(() => {
    mocks.conversations = [conversation({ responsavelId: ANA, naoLidas: [{ userId: ANA, total: 4 }, { userId: null, total: 1 }] })]
  })

  it('troca o responsável e os leads; TODO o pendente de não lidas passa ao novo; a carteira não muda', async () => {
    const result = await assignOrTransferConversation(companyCtx(['gerente']), CONV, BRUNO)
    expect(result.resultado).toBe('transferida')
    expect(mocks.findOneAndUpdate.mock.calls[0]![0]).toMatchObject({ responsavelId: ANA })
    const [, unread] = mocks.updateOne.mock.calls[0]!
    expect(unread.$set.naoLidas).toHaveLength(1)
    expect(String(unread.$set.naoLidas[0].userId)).toBe(BRUNO)
    expect(unread.$set.naoLidas[0].total).toBe(5)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    expect(mocks.reassignOpenLeads).toHaveBeenCalledWith(IDS.companyA, expect.anything(), BRUNO, expect.anything())
    expect(mocks.recordConversationEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'transferida', dados: { deId: ANA, deNome: 'Ana', paraId: BRUNO, paraNome: 'Bruno' } }))
    expect(mocks.publishConversationAssigned).toHaveBeenCalledWith(expect.objectContaining({ acao: 'transferida', deUserId: ANA, paraUserId: BRUNO }))
  })

  it('para quem já é o responsável: nada é gravado (sem pílula, auditoria nem evento)', async () => {
    const result = await assignOrTransferConversation(companyCtx(['gerente']), CONV, ANA)
    expect(result.resultado).toBe('inalterada')
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
    expect(mocks.recordConversationEvent).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.publishConversationOwnership).not.toHaveBeenCalled()
  })

  it('corrida: outra pessoa mudou o responsável antes → 409 ALREADY_TAKEN com o atual, sem efeitos', async () => {
    mocks.findOneAndUpdate.mockImplementationOnce(() => {
      mocks.conversations = [{ ...mocks.conversations[0]!, responsavelId: ME }]
      return null
    })
    await expect(assignOrTransferConversation(companyCtx(['gerente']), CONV, BRUNO)).rejects.toMatchObject({
      status: 409, code: 'ALREADY_TAKEN', details: { responsavelId: ME, responsavelNome: 'Carlos' },
    })
    expect(mocks.reassignOpenLeads).not.toHaveBeenCalled()
    expect(mocks.recordAudit).not.toHaveBeenCalled()
  })

  it('opt-out não impede atribuir/transferir', async () => {
    mocks.conversations = [{ ...mocks.conversations[0]!, optOut: true }]
    await expect(assignOrTransferConversation(companyCtx(['gerente']), CONV, BRUNO)).resolves.toMatchObject({ resultado: 'transferida' })
  })
})

describe('regras comuns', () => {
  it('destino não elegível para a filial da conversa → 422 SELLER_NOT_ELIGIBLE', async () => {
    mocks.scopes.set(BRUNO, [IDS.branch2])
    await expect(assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)).rejects.toMatchObject({ status: 422, code: 'SELLER_NOT_ELIGIBLE' })
    expect(mocks.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('fora do escopo de quem atribui (outra filial) → 404, sem revelar a conversa', async () => {
    mocks.conversations = [conversation({ filialId: IDS.branch2 })]
    await expect(assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)).rejects.toMatchObject({ status: 404 })
  })

  it('conversa sem filial: Gerente/Supervisor não a veem; a Diretoria atribui só para destino com escopo global', async () => {
    mocks.conversations = [conversation({ filialId: null })]
    await expect(assignOrTransferConversation(companyCtx(['supervisor']), CONV, BRUNO)).rejects.toMatchObject({ status: 404 })
    await expect(assignOrTransferConversation(companyCtx(['diretoria']), CONV, BRUNO)).rejects.toMatchObject({ status: 422 })
    mocks.scopes.set(BRUNO, 'global')
    await expect(assignOrTransferConversation(companyCtx(['diretoria']), CONV, BRUNO)).resolves.toMatchObject({ resultado: 'atribuida' })
  })

  it('Vendedor (sem conversations.assign) → 403', async () => {
    await expect(assignOrTransferConversation(companyCtx(['vendedor']), CONV, BRUNO)).rejects.toMatchObject({ status: 403 })
  })

  it('rota: slug inexistente/sem acesso → 404; sem a permissão → 403; corpo inválido → 400; ok → 200', async () => {
    const req = () => new NextRequest(`http://x/api/acme/conversations/${CONV}/assign`, { method: 'POST', body: JSON.stringify({ responsavelId: BRUNO }) })
    const params = { params: Promise.resolve({ slug: 'acme', id: CONV }) }
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await assignRoute(req(), params)).status).toBe(404)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await assignRoute(req(), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    expect((await assignRoute(new NextRequest(`http://x/api/acme/conversations/${CONV}/assign`, { method: 'POST', body: JSON.stringify({ responsavelId: 'x' }) }), params)).status).toBe(400)
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    const res = await assignRoute(req(), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data).toMatchObject({ resultado: 'atribuida', responsavelId: BRUNO })
  })
})

describe('lote', () => {
  it('aplica nas válidas e devolve as ignoradas com o motivo (já é o responsável, fora do escopo, já mudou)', async () => {
    const OUT = 'c0000000000000000000000e'
    const RACE = 'c0000000000000000000000f'
    mocks.conversations = [
      conversation(),
      conversation({ _id: CONV2, responsavelId: BRUNO }),
      conversation({ _id: OUT, filialId: IDS.branch2 }),
      conversation({ _id: RACE, responsavelId: ANA }),
    ]
    mocks.findOneAndUpdate.mockImplementation((filter: { _id: string }, update: { $set: Record<string, unknown> }) =>
      filter._id === RACE ? null : { ...mocks.conversations.find((item) => item._id === filter._id), ...update.$set },
    )
    const result = await bulkAssignConversations(companyCtx(['gerente']), [CONV, CONV2, OUT, RACE], BRUNO)
    expect(result.aplicadas).toEqual([{ id: CONV, acao: 'atribuida' }])
    expect(result.ignoradas).toEqual([
      { id: CONV2, motivo: 'ja_responsavel' },
      { id: OUT, motivo: 'fora_do_escopo' },
      { id: RACE, motivo: 'ja_mudou' },
    ])
  })

  it('destino não elegível em uma das filiais: só aquela conversa é ignorada', async () => {
    mocks.conversations = [conversation(), conversation({ _id: CONV2, filialId: IDS.branch2 })]
    const result = await bulkAssignConversations(companyCtx(['gerente'], [IDS.branch1, IDS.branch2]), [CONV, CONV2], BRUNO)
    expect(result.aplicadas).toEqual([{ id: CONV, acao: 'atribuida' }])
    expect(result.ignoradas).toEqual([{ id: CONV2, motivo: 'nao_elegivel' }])
  })
})

describe('vendedores elegíveis', () => {
  beforeEach(() => {
    mocks.members = [
      { id: BRUNO, nome: 'Bruno', email: '', filiais: [] },
      { id: ANA, nome: 'Ana', email: '', filiais: [] },
      { id: 'd00000000000000000000000', nome: 'Diretor', email: '', filiais: [] },
      { id: 'e00000000000000000000000', nome: 'Global', email: '', filiais: [] },
    ]
    mocks.scopes = new Map<string, null | 'global' | string[]>([[BRUNO, [IDS.branch1, IDS.branch2]], [ANA, [IDS.branch1]], ['d00000000000000000000000', null], ['e00000000000000000000000', 'global']])
  })

  it('interseção pelas filiais de todas as conversas; quem não pode receber fica de fora', async () => {
    mocks.conversations = [conversation(), conversation({ _id: CONV2, filialId: IDS.branch2 })]
    const sellers = await listAssignableSellers(companyCtx(['gerente'], [IDS.branch1, IDS.branch2]), [CONV, CONV2])
    expect(sellers.map((seller) => seller.nome)).toEqual(['Bruno', 'Global'])
  })

  it('uma conversa só: o responsável atual não aparece', async () => {
    mocks.conversations = [conversation({ responsavelId: ANA })]
    const sellers = await listAssignableSellers(companyCtx(['gerente']), [CONV])
    expect(sellers.map((seller) => seller.nome)).toEqual(['Bruno', 'Global'])
  })
})
