import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Entradas no funil: mensagem recebida (desconhecido → Prospecção; cliente → Lead), criação
 * manual (cliente da base ou temporário) e vínculo do contato (transferir, mesclar, converter).
 */

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  leadFindOne: vi.fn(),
  leadNew: vi.fn(),
  leadSaveError: null as unknown,
  leadUpdateOne: vi.fn(),
  leadFindOneAndUpdate: vi.fn(),
  leadDeleteOne: vi.fn(),
  leadEventCreate: vi.fn(),
  leadEventUpdateMany: vi.fn(),
  clientFindOne: vi.fn(),
  contactFindOne: vi.fn(),
  contactUpsert: vi.fn(),
  branchExists: vi.fn(),
  findScopedClient: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
  isMember: vi.fn(),
  /** Quadro da empresa no caso; `null` = o de fábrica. */
  board: null as unknown,
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, userChannel: (id: string) => `private-user-${id}` }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: mocks.isMember, memberNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/funnel/services/lead-query', () => ({ getLeadCard: vi.fn(async (_ctx: unknown, id: string) => ({ id })) }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: mocks.findScopedClient }))
// Jornada publicitária (ZC-93): coberta em __tests__/features/marketing.
vi.mock('@/features/marketing/services/journey-merge', () => ({ linkJourney: vi.fn(), mergeJourney: vi.fn() }))
vi.mock('@/lib/db/models/LeadEvent', () => ({ LeadEvent: { create: mocks.leadEventCreate, updateMany: mocks.leadEventUpdateMany } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: mocks.branchExists } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.clientFindOne(...a)) } }))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    findOne: (...a: unknown[]) => chain(mocks.contactFindOne(...a)),
    findOneAndUpdate: (...a: unknown[]) => chain(mocks.contactUpsert(...a)),
  },
}))
vi.mock('@/lib/db/models/Lead', () => {
  class Lead {
    [key: string]: unknown
    constructor(data: Record<string, unknown>) {
      Object.assign(this, data, { _id: 'lead-new' })
      mocks.leadNew(data)
    }
    set() {}
    async save() {
      if (mocks.leadSaveError) throw mocks.leadSaveError
      const plain = { ...this }
      return { toObject: () => plain }
    }
    static findOne = (...a: unknown[]) => chain(mocks.leadFindOne(...a))
    static updateOne = mocks.leadUpdateOne
    static findOneAndUpdate = (...a: unknown[]) => chain(mocks.leadFindOneAndUpdate(...a))
    static deleteOne = mocks.leadDeleteOne
  }
  return { Lead, OPEN_LEAD_FILTER: { emAndamento: true } }
})
// Quadro do funil (ZC-29): estes testes usam o de fábrica, sem banco.
vi.mock('@/features/funnel/services/funnel-board-service', async () => {
  const { DEFAULT_FUNNEL_BOARD, columnOf, creatableColumns } = await import('@/features/funnel/board')
  const { DomainError } = await import('@/lib/auth/company-route')
  return {
    getFunnelBoard: async () => mocks.board ?? DEFAULT_FUNNEL_BOARD,
    assertStage: (board: typeof DEFAULT_FUNNEL_BOARD, key: string) => columnOf(board, key) ?? (() => { throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, 'COLUMN_NOT_FOUND') })(),
    assertCreatableStage: (board: typeof DEFAULT_FUNNEL_BOARD, key: string) => {
      const column = columnOf(board, key)
      if (!column) throw new DomainError(400, `A etapa "${key}" não existe no funil desta empresa.`, 'COLUMN_NOT_FOUND')
      if (column.tipo !== 'andamento' || !creatableColumns(board).some((item) => item.key === key)) {
        throw new DomainError(400, `Leads não podem ser criados em ${column.nome}.`, 'COLUMN_NOT_CREATABLE')
      }
      return column
    },
  }
})

import { POST as createRoute } from '@/app/api/[slug]/leads/route'
import { createLead } from '@/features/funnel/services/lead-creation-service'
import { onInboundMessage } from '@/features/funnel/services/lead-automation'
import { createManualLead } from '@/features/funnel/services/lead-manual-service'
import { attachContactLeadToClient } from '@/features/funnel/services/lead-link-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const OID = (n: number) => n.toString(16).padStart(24, '0')
const CLIENT = OID(1)
const CONTACT = OID(2)
const SELLER = OID(3)
const PHONE = '5541999990000'

/** `findOne` com `emAndamento: true` é a busca do lead em andamento (ZC-29); sem ele, o topo da coluna. */
let openLeads: Array<Record<string, unknown>> = []
const matchesOpen = (filter: Record<string, unknown>) =>
  openLeads.find((lead) => (filter.clientId ? String(lead.clientId) === String(filter.clientId) : !lead.clientId && String(lead.contactId) === String(filter.contactId))) ?? null

const post = (body: unknown) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify(body) })
const routeParams = { params: Promise.resolve({ slug: 'acme' }) }

beforeEach(() => {
  vi.clearAllMocks()
  openLeads = []
  mocks.leadSaveError = null
  mocks.board = null
  mocks.leadFindOne.mockImplementation((filter: Record<string, unknown>) => {
    if (filter.emAndamento === true) return matchesOpen(filter)
    return { ordem: 100 }
  })
  mocks.leadFindOneAndUpdate.mockImplementation((filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => ({ ...openLeads.find((l) => l._id === filter._id), ...update.$set }))
  mocks.leadDeleteOne.mockResolvedValue({ deletedCount: 1 })
  mocks.isMember.mockResolvedValue(true)
  mocks.branchExists.mockResolvedValue(true)
  mocks.contactFindOne.mockReturnValue(null)
  mocks.contactUpsert.mockImplementation((filter: Record<string, unknown>, update: { $setOnInsert: Record<string, unknown> }) => ({ _id: CONTACT, ...filter, ...update.$setOnInsert, optOutEm: null }))
  mocks.findScopedClient.mockResolvedValue({ _id: CLIENT, filialId: IDS.branch1, vendedorId: SELLER, optOut: null, razaoSocial: 'Acme Transportes' })
})

describe('createLead (único ponto de criação)', () => {
  it('cria no topo da coluna, registra evento "criacao", audita CRIAR e publica lead-created', async () => {
    const { lead, created } = await createLead({ companyId: IDS.companyA, etapa: 'lead', clientId: CLIENT, filialId: IDS.branch1, origem: 'manual', userId: IDS.user })
    expect(created).toBe(true)
    expect(lead.ordem).toBe(100 - 1024)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'criacao', para: 'lead', caminho: 'manual' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Lead', acao: 'CRIAR', companyId: IDS.companyA }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ event: 'lead-created', filialId: IDS.branch1 }))
  })

  it('com lead em andamento devolve o existente sem duplicar (inclusive na corrida do índice único)', async () => {
    openLeads = [{ _id: 'lead-old', clientId: CLIENT, etapa: 'venda_quente' }]
    const again = await createLead({ companyId: IDS.companyA, etapa: 'lead', clientId: CLIENT, filialId: null, origem: 'inbound', userId: null })
    expect(again).toMatchObject({ created: false, lead: { _id: 'lead-old' } })
    expect(mocks.leadNew).not.toHaveBeenCalled()

    openLeads = []
    mocks.leadSaveError = Object.assign(new Error('dup'), { code: 11000 })
    mocks.leadFindOne.mockImplementationOnce(() => null).mockImplementationOnce(() => ({ ordem: 0 })).mockImplementationOnce(() => ({ _id: 'lead-raced' }))
    const raced = await createLead({ companyId: IDS.companyA, etapa: 'lead', clientId: CLIENT, filialId: null, origem: 'inbound', userId: null })
    expect(raced).toMatchObject({ created: false, lead: { _id: 'lead-raced' } })
  })
})

describe('entrada por mensagem (onInboundMessage)', () => {
  it('número desconhecido sem lead → Prospecção, sem responsável, pelo contato', async () => {
    await onInboundMessage(IDS.companyA, { _id: CONTACT as never, clientId: null, filialId: null, optOutEm: null })
    expect(mocks.leadNew).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'prospeccao', clientId: null, responsavelId: null }))
    expect(String(mocks.leadNew.mock.calls[0]![0].contactId)).toBe(CONTACT)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'criacao', caminho: 'inbound', userId: null }))
  })

  it('cliente cadastrado sem lead em andamento (mesmo com lead convertido antigo) → Lead, dono = vendedor do cliente', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, filialId: IDS.branch1, vendedorId: SELLER, optOut: null })
    await onInboundMessage(IDS.companyA, { _id: CONTACT as never, clientId: CLIENT as never })
    const data = mocks.leadNew.mock.calls[0]![0]
    expect(data).toMatchObject({ etapa: 'lead' })
    expect(String(data.responsavelId)).toBe(SELLER)
    expect(data.respondeuEm).toBeInstanceOf(Date)
  })

  it('não cria lead para cliente ou contato em opt-out, nem duplica quem já está no funil', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, filialId: null, vendedorId: null, optOut: { em: new Date() } })
    await onInboundMessage(IDS.companyA, { _id: CONTACT as never, clientId: CLIENT as never })
    await onInboundMessage(IDS.companyA, { _id: CONTACT as never, clientId: null, optOutEm: new Date() })
    openLeads = [{ _id: 'lead-temp', clientId: null, contactId: CONTACT, etapa: 'prospeccao', respondeuEm: new Date() }]
    await onInboundMessage(IDS.companyA, { _id: CONTACT as never, clientId: null, optOutEm: null })
    expect(mocks.leadNew).not.toHaveBeenCalled()
  })

  it('retomada depois de o lead original ser encerrado: volta a ele, sem cair no lead B nem abrir outro (ZC-93)', async () => {
    const MESSAGE = OID(9)
    const original = { _id: 'lead-a', clientId: null, contactId: CONTACT, etapa: 'perdido', mensagemOrigemId: MESSAGE }
    openLeads = [{ _id: 'lead-b', clientId: null, contactId: CONTACT, etapa: 'prospeccao', respondeuEm: new Date() }]
    mocks.leadFindOne.mockImplementation((filter: Record<string, unknown>) => {
      const byMessage = filter.$or as Array<Record<string, unknown>> | undefined
      if (byMessage) return byMessage.some((item) => String(item.mensagemOrigemId ?? '') === MESSAGE) ? original : null
      return filter.emAndamento === true ? matchesOpen(filter) : { ordem: 100 }
    })
    const contact = { _id: CONTACT as never, clientId: null, optOutEm: null }
    expect(await onInboundMessage(IDS.companyA, contact, new Date(), MESSAGE as never)).toMatchObject({ created: true, lead: { _id: 'lead-a' } })
    expect(mocks.leadNew).not.toHaveBeenCalled()
    // Outra mensagem do mesmo contato segue no lead em andamento, sem contar como criação.
    expect(await onInboundMessage(IDS.companyA, contact, new Date(), OID(8) as never)).toMatchObject({ created: false, lead: { _id: 'lead-b' } })
  })
})

describe('POST /api/{slug}/leads (criação manual)', () => {
  it('cliente da base: cria com quem criou como responsável → 201', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await createRoute(post({ tipo: 'cliente', etapa: 'venda_quente', clientId: CLIENT }), routeParams)
    expect(res.status).toBe(201)
    const data = mocks.leadNew.mock.calls[0]![0]
    expect(data.etapa).toBe('venda_quente')
    expect(String(data.responsavelId)).toBe(IDS.user)
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'criacao', caminho: 'manual' }))
  })

  it('temporário: nome + WhatsApp viram contato não identificado e o lead fica sem cliente', async () => {
    const ctx = companyCtx(['gerente'])
    await createManualLead(ctx, { tipo: 'temporario', etapa: 'prospeccao', nome: 'Maria', celular: PHONE, filialId: IDS.branch1 })
    const [filter, update] = mocks.contactUpsert.mock.calls[0]!
    expect(filter).toMatchObject({ celular: PHONE, clientId: null })
    expect(update.$setOnInsert).toMatchObject({ nome: 'Maria', origem: 'cadastro' })
    expect(mocks.leadNew).toHaveBeenCalledWith(expect.objectContaining({ clientId: null, etapa: 'prospeccao' }))
  })

  it('cliente já no funil → 409 informando a etapa; celular de cliente cadastrado → 409', async () => {
    openLeads = [{ _id: 'lead-old', clientId: CLIENT, etapa: 'lead' }]
    await expect(createManualLead(companyCtx(['gerente']), { tipo: 'cliente', etapa: 'prospeccao', clientId: CLIENT })).rejects.toMatchObject({ status: 409, message: expect.stringContaining('Lead') })
    mocks.contactFindOne.mockReturnValue({ clientId: CLIENT })
    mocks.clientFindOne.mockReturnValue({ razaoSocial: 'Acme Transportes' })
    await expect(
      createManualLead(companyCtx(['gerente']), { tipo: 'temporario', etapa: 'prospeccao', nome: 'Maria', celular: PHONE, filialId: IDS.branch1 }),
    ).rejects.toMatchObject({ status: 409, code: 'PHONE_BELONGS_TO_CLIENT' })
    expect(mocks.leadNew).not.toHaveBeenCalled()
  })

  it('Vendedor não atribui a outra pessoa (403); Convertido não é etapa de criação (400)', async () => {
    await expect(createManualLead(companyCtx(['vendedor']), { tipo: 'cliente', etapa: 'lead', clientId: CLIENT, responsavelId: SELLER })).rejects.toMatchObject({ status: 403 })
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    expect((await createRoute(post({ tipo: 'cliente', etapa: 'convertido', clientId: CLIENT }), routeParams)).status).toBe(400)
  })

  it('sem funnel.create → 403; slug inexistente/sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['diretoria']))
    expect((await createRoute(post({ tipo: 'cliente', etapa: 'lead', clientId: CLIENT }), routeParams)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await createRoute(post({ tipo: 'cliente', etapa: 'lead', clientId: CLIENT }), routeParams)).status).toBe(404)
  })
})

describe('vínculo do contato ao cliente', () => {
  const client = { _id: CLIENT as never, filialId: IDS.branch1 as never, vendedorId: SELLER as never, optOut: null }
  const base = { contactId: CONTACT as never, targetContactId: CONTACT as never, client }

  it('"Vincular": o lead do contato passa ao cliente na mesma etapa, com filial e vendedor do cliente', async () => {
    openLeads = [{ _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'prospeccao', responsavelId: null }]
    const result = await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: false })
    expect(result).toEqual({ leadId: 'lead-temp', mesclado: false })
    const update = mocks.leadFindOneAndUpdate.mock.calls[0]![1].$set
    expect(update).toMatchObject({ clientId: CLIENT, filialId: IDS.branch1, responsavelId: SELLER })
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'vinculo', caminho: 'vinculo' }))
    expect(mocks.leadEventCreate).not.toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa' }))
  })

  it('"Vincular e converter em lead": Prospecção → Lead pelo caminho "vinculo"', async () => {
    openLeads = [{ _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'prospeccao', responsavelId: null }]
    mocks.leadFindOneAndUpdate.mockImplementation((filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => ({ ...openLeads[0], ...update.$set, _id: filter._id }))
    await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: true })
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa', de: 'prospeccao', para: 'lead', caminho: 'vinculo' }))
  })

  it('"Vincular e converter" segue as automações da empresa: entrada → resposta configuradas (ZC-29)', async () => {
    const { DEFAULT_FUNNEL_BOARD } = await import('@/features/funnel/board')
    const custom = (key: string) => ({ key, nome: key, cor: '#2563EB', icone: 'star' as const, descricao: '', tipo: 'andamento' as const, permiteCriacao: true, cancelaCotacoes: false, exigeJustificativa: false })
    mocks.board = {
      colunas: [...DEFAULT_FUNNEL_BOARD.colunas, custom('col-triagem'), custom('col-negociacao')],
      ordem: ['col-triagem', 'prospeccao', 'lead', 'col-negociacao', 'venda_quente', 'convertido'],
      automacoes: { entrada: 'col-triagem', resposta: 'col-negociacao', primeiraCotacao: 'venda_quente' },
    }
    openLeads = [{ _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'col-triagem', responsavelId: null }]
    mocks.leadFindOneAndUpdate.mockImplementation((filter: Record<string, unknown>, update: { $set: Record<string, unknown> }) => ({ ...openLeads[0], ...update.$set, _id: filter._id }))
    await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: true })
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'etapa', de: 'col-triagem', para: 'col-negociacao', caminho: 'vinculo' }))

    // Sem lead nenhum: o lead do cliente nasce na coluna da resposta; com ela desligada, na de entrada.
    openLeads = []
    await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: true })
    expect(mocks.leadNew).toHaveBeenLastCalledWith(expect.objectContaining({ etapa: 'col-negociacao' }))
    mocks.board = { ...(mocks.board as object), automacoes: { entrada: 'col-triagem', resposta: null, primeiraCotacao: null } }
    await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: true })
    expect(mocks.leadNew).toHaveBeenLastCalledWith(expect.objectContaining({ etapa: 'col-triagem' }))
  })

  it('cliente já tem lead em andamento → mescla: histórico vai para o lead do cliente e o temporário é removido', async () => {
    openLeads = [
      { _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'prospeccao', responsavelId: IDS.user },
      { _id: 'lead-client', companyId: IDS.companyA, clientId: CLIENT, etapa: 'venda_quente', responsavelId: null },
    ]
    const result = await attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: true })
    expect(result).toEqual({ leadId: 'lead-client', mesclado: true })
    expect(mocks.leadEventUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'lead-temp' }), { $set: { leadId: 'lead-client' } }, expect.anything())
    expect(mocks.leadDeleteOne).toHaveBeenCalledWith(expect.objectContaining({ _id: 'lead-temp' }), expect.anything())
    // Redirecionamento para quem ainda guarda o id do temporário (ZC-93).
    expect(mocks.leadUpdateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: 'lead-client' }), { $addToSet: { leadsAbsorvidos: { $each: ['lead-temp'] } } }, expect.anything())
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Lead', entidadeId: 'lead-temp', acao: 'EXCLUIR' }))
    expect(mocks.leadEventCreate).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'mescla' }))
  })

  it('dois vínculos simultâneos do mesmo contato: só quem remove o temporário fica com ele; o outro recebe 409', async () => {
    const OTHER = OID(9)
    openLeads = [
      { _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'prospeccao', responsavelId: null },
      { _id: 'lead-b', companyId: IDS.companyA, clientId: CLIENT, etapa: 'venda_quente', responsavelId: null },
      { _id: 'lead-c', companyId: IDS.companyA, clientId: OTHER, etapa: 'venda_quente', responsavelId: null },
    ]
    // Os dois já leram o temporário; o banco só deixa um removê-lo.
    mocks.leadDeleteOne.mockResolvedValueOnce({ deletedCount: 1 }).mockResolvedValue({ deletedCount: 0 })
    const results = await Promise.allSettled([
      attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: false }),
      attachContactLeadToClient(companyCtx(['gerente']), { ...base, client: { ...client, _id: OTHER as never }, converter: false }),
    ])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    expect(results.find((item) => item.status === 'rejected')).toMatchObject({ reason: { status: 409, code: 'ALREADY_LINKED' } })
    // Só remove quem ainda está sem cliente, e um único destino recebe o histórico e o redirecionamento.
    expect(mocks.leadDeleteOne).toHaveBeenCalledWith(expect.objectContaining({ _id: 'lead-temp', clientId: null }), expect.anything())
    expect(mocks.leadUpdateOne.mock.calls.filter(([, update]) => update.$addToSet?.leadsAbsorvidos)).toHaveLength(1)
    expect(mocks.leadEventUpdateMany).toHaveBeenCalledTimes(1)
    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
  })

  it('o lead do contato já passou a outro cliente: a transferência recusa com 409 e não registra nada', async () => {
    openLeads = [{ _id: 'lead-temp', companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'prospeccao', responsavelId: null }]
    mocks.leadFindOneAndUpdate.mockReturnValue(null)
    await expect(attachContactLeadToClient(companyCtx(['gerente']), { ...base, converter: false })).rejects.toMatchObject({ status: 409, code: 'ALREADY_LINKED' })
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.leadEventCreate).not.toHaveBeenCalled()
  })
})
