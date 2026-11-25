import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clientFind: vi.fn(),
  clientSelect: vi.fn(),
  contactFind: vi.fn(),
  campaignFind: vi.fn(),
  fields: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  contacts: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  campaigns: [] as Array<Record<string, unknown>>,
  leads: [] as Array<Record<string, unknown>>,
}))
const query = (value: () => unknown, onSelect?: (fields: string) => void) => {
  const q: Record<string, unknown> = {
    select: (fields: string) => (onSelect?.(fields), q),
    sort: () => q,
    limit: () => q,
    lean: () => Promise.resolve(value()),
  }
  return q
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: (filter: unknown) => (mocks.clientFind(filter), query(() => mocks.clients, mocks.clientSelect)) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: (filter: unknown) => (mocks.contactFind(filter), query(() => mocks.contacts)) } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { find: () => query(() => mocks.conversations) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: () => query(() => []) } }))
vi.mock('@/lib/db/models/Campaign', () => ({
  Campaign: { find: (filter: Record<string, unknown>) => (mocks.campaignFind(filter), query(() => ('$or' in filter || 'status' in filter ? [] : mocks.campaigns))) },
}))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    find: (filter: { etapa?: string }) => query(() => mocks.leads.filter((lead) => !filter.etapa || lead.etapa === filter.etapa)),
    countDocuments: async () => 0,
  },
}))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map()) }))
vi.mock('@/features/clients/services/purchase-status-service', () => ({ getPurchaseRules: vi.fn(async () => null), clientPurchaseStatus: vi.fn() }))
vi.mock('@/features/clients/services/purchase-profile-service', () => ({ getPurchaseProfile: vi.fn(async () => null) }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getVisibleCustomFields: mocks.fields }))
vi.mock('@/features/funnel/services/lead-access', () => ({
  leadScopeFilter: async () => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }),
  findScopedLead: async (_ctx: unknown, id: string) => mocks.leads.find((lead) => String(lead._id) === id),
}))
vi.mock('@/features/funnel/services/funnel-board-service', async () => {
  const { DEFAULT_FUNNEL_BOARD } = await import('@/features/funnel/board')
  return { getFunnelBoard: async () => DEFAULT_FUNNEL_BOARD }
})

import { getLeadCard, listFunnel } from '@/features/funnel/services/lead-query'
import type { CustomFieldDto } from '@/features/custom-fields/types'
import { companyCtx, IDS } from '../../helpers/auth'

const hex = (n: number) => n.toString(16).padStart(24, '0')
const CLIENT = hex(100)
const CONTACT = hex(200)

const def = (chave: string, over: Partial<CustomFieldDto> = {}) =>
  ({ chave, rotulo: chave, tipo: 'texto', colunaFonte: null, permissao: null, usos: { lista: false, filtro: false, funil: true }, ...over }) as CustomFieldDto

const ctxWith = (...keys: string[]) => Object.assign(companyCtx(['diretoria']), { can: (key: string) => keys.includes(key) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.leads = [
    { _id: hex(1), companyId: IDS.companyA, clientId: CLIENT, contactId: null, etapa: 'lead', ordem: 0, interesse: 1, respondeuEm: null, responsavelId: null, campanhaOrigemId: hex(300), motivoPerda: null, ultimaMovimentacaoEm: new Date('2026-11-20'), filialId: IDS.branch1 },
    { _id: hex(2), companyId: IDS.companyA, clientId: null, contactId: CONTACT, etapa: 'lead', ordem: 1, interesse: 1, respondeuEm: null, responsavelId: null, campanhaOrigemId: null, motivoPerda: null, ultimaMovimentacaoEm: new Date('2026-11-20'), filialId: IDS.branch1 },
  ]
  mocks.clients = [{ _id: CLIENT, razaoSocial: 'Transportes Lima', documento: '12345678000190', cidade: 'Cascavel', uf: 'PR', campos: { porte: 'Grande', frota: 12, vazio: '', oculto: 'x' } }]
  mocks.contacts = [
    { _id: hex(201), clientId: CLIENT, nome: 'Rita', celular: '5545999887766', telefone: null, principal: true },
    { _id: CONTACT, clientId: null, nome: 'João', celular: '5545988776655', telefone: null, principal: false },
  ]
  mocks.conversations = [
    { _id: hex(400), clientId: CLIENT, contactId: hex(201), ultimaMensagemEm: new Date('2026-11-24T10:00:00Z'), janelaExpiraEm: null },
    { _id: hex(401), clientId: CLIENT, contactId: hex(201), ultimaMensagemEm: new Date('2026-11-25T10:00:00Z'), janelaExpiraEm: new Date('2026-11-26T10:00:00Z') },
  ]
  mocks.campaigns = [{ _id: hex(300), nome: 'Pneus de inverno' }]
  mocks.fields.mockResolvedValue([def('porte'), def('frota', { tipo: 'numero' }), def('vazio'), def('lista', { usos: { lista: true, filtro: true, funil: false } })])
})

describe('dados do card do funil (ZC-46)', () => {
  it('traz documento, cidade/UF, telefone principal, campanha, conversa mais recente e só os campos do card com valor', async () => {
    const funnel = await listFunnel(ctxWith('funnel.view', 'clients.view'), {})
    const [comCliente, semCliente] = funnel.colunas.lead!.cards
    expect(comCliente).toMatchObject({
      documento: '12345678000190', cidade: 'Cascavel', uf: 'PR', telefone: '5545999887766', campanhaNome: 'Pneus de inverno',
      conversationId: hex(401), ultimaMensagemEm: '2026-11-25T10:00:00.000Z', janelaExpiraEm: '2026-11-26T10:00:00.000Z',
    })
    // `vazio` (sem valor), `lista` (uso desligado) e `oculto` (sem definição visível) ficam de fora.
    expect(comCliente!.camposFunil).toEqual({ porte: 'Grande', frota: 12 })
    expect(funnel.camposCard!.map((field) => field.chave)).toEqual(['porte', 'frota', 'vazio'])
    expect(semCliente).toMatchObject({ semCliente: true, celular: '5545988776655', telefone: null, documento: null, camposFunil: {} })
  })

  it('uma consulta de clientes para todos os cards, com a projeção dos campos pedidos e o companyId', async () => {
    await listFunnel(ctxWith('funnel.view', 'clients.view'), {})
    expect(mocks.clientFind).toHaveBeenCalledTimes(1)
    expect(mocks.clientFind.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA })
    expect(mocks.clientSelect.mock.calls[0]![0]).toContain('campos.porte')
    expect(mocks.clientSelect.mock.calls[0]![0]).not.toContain('campos.lista')
    expect(mocks.contactFind).toHaveBeenCalledTimes(1)
  })

  it('sem clients.view o telefone do contato do cliente não sai do servidor', async () => {
    const funnel = await listFunnel(ctxWith('funnel.view'), {})
    expect(funnel.colunas.lead!.cards[0]!.telefone).toBeNull()
    const contactQuery = JSON.stringify(mocks.contactFind.mock.calls[0]![0])
    expect(contactQuery).not.toContain('principal')
  })

  it('campo com permissão que a pessoa não tem não aparece (a lista visível já vem filtrada)', async () => {
    mocks.fields.mockResolvedValue([def('porte')])
    const funnel = await listFunnel(ctxWith('funnel.view', 'clients.view'), {})
    expect(funnel.colunas.lead!.cards[0]!.camposFunil).toEqual({ porte: 'Grande' })
    expect(mocks.fields).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA }), 'clientes')
  })

  it('o card devolvido depois de uma ação (getLeadCard) mantém os campos do card', async () => {
    const card = await getLeadCard(ctxWith('funnel.view', 'clients.view'), hex(1))
    expect(card.camposFunil).toEqual({ porte: 'Grande', frota: 12 })
  })
})
