import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { planLimitsMock } from '../../helpers/plan-limits'

/**
 * Cadastro rápido no vínculo do contato: cliente e vínculo valem juntos. O banco é simulado com o que a transação
 * garante — a escrita feita com a sessão só fica depois de concluir; sem a sessão, fica na hora.
 */

type Doc = Record<string, unknown>
const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  recordAudit: vi.fn(),
  notifyTotal: vi.fn(),
  attachLead: vi.fn(),
  contact: {} as Record<string, unknown>,
  clients: [] as Array<Record<string, unknown>>,
  saves: 0,
  /** O que outra pessoa faz depois de o cadastro começar. */
  afterSave: null as null | (() => void),
  /** Vezes em que o banco manda refazer a transação. */
  retries: 0,
  conversation: {} as Record<string, unknown>,
  /** Depois do cadastro, toda leitura do cliente e da ficha falha. */
  readsFail: false,
}))

const chain = (read: () => unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: async () => read() }
  return query
}

vi.mock('@/lib/db/transaction', () => ({
  inTransaction: async (run: (session: { writes: Array<() => void> }) => Promise<unknown>) => {
    for (;;) {
      const session = { writes: [] as Array<() => void> }
      const result = await run(session)
      if (mocks.retries-- > 0) continue
      session.writes.forEach((write) => write())
      return result
    }
  },
}))
const write = (options: { session?: { writes: Array<() => void> } } | undefined, apply: () => void) => (options?.session ? void options.session.writes.push(apply) : apply())

vi.mock('@/lib/db/models/Client', () => {
  class Client {
    [key: string]: unknown
    constructor(data: Doc) {
      Object.assign(this, data, { _id: `cliente-${mocks.saves}` })
    }
    set() {}
    async save(options?: { session?: { writes: Array<() => void> } }) {
      mocks.saves += 1
      write(options, () => mocks.clients.push({ ...this }))
      mocks.afterSave?.()
    }
    toObject() {
      return { ...this }
    }
    static exists = async () => null
    static updateOne = vi.fn()
    static findOne = (filter: Doc) => chain(() => mocks.clients.find((item) => item._id === filter._id) ?? null)
  }
  return { Client }
})
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: {
    findOne: () => chain(() => ({ ...mocks.contact })),
    find: () => chain(() => []),
    exists: async () => null,
    updateOne: async (filter: Doc, update: { $set: Doc }, options?: { session?: { writes: Array<() => void> } }) => {
      if (filter.clientId === null && mocks.contact.clientId) return { matchedCount: 0 }
      write(options, () => Object.assign(mocks.contact, update.$set))
      return { matchedCount: 1 }
    },
  },
}))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    find: () => chain(() => [{ ...mocks.conversation }]),
    findOne: () => chain(() => ({ ...mocks.conversation })),
    findById: () => chain(() => ({ ...mocks.conversation })),
    updateOne: async (_filter: Doc, update: { $set: Doc }) => Object.assign(mocks.conversation, update.$set),
  },
}))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: async () => mocks.conversation }))
vi.mock('@/features/conversations/services/conversation-events', () => ({ publishConversationUpdated: vi.fn(), publishConversationOwnership: vi.fn(), recordConversationEvent: vi.fn() }))
vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: vi.fn(), reassignOpenLeads: vi.fn() }))
const failingRead = () => {
  if (mocks.readsFail) throw new Error('leitura indisponível')
}
vi.mock('@/lib/db/models/ClientMemory', () => ({ ClientMemory: { find: () => chain(() => (failingRead(), [])) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { exists: async () => ({ _id: 'b' }), find: () => chain(() => []) } }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/company-plan/services/plan-limits', async () => ({ ...(await planLimitsMock()), notifyTotalChanged: mocks.notifyTotal }))
vi.mock('@/features/clients/services/client-access', async (original) => {
  const { Client } = await import('@/lib/db/models/Client')
  return { ...(await original<object>()), assertClientPlacement: vi.fn(), findScopedClient: async (_ctx: unknown, id: string) => (failingRead(), Client).findOne({ _id: id }).lean() }
})
vi.mock('@/features/users/services/company-members', () => ({ memberNames: async () => new Map(), isCompanyMember: async () => true }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))
vi.mock('@/features/classificador/services/settings-store', () => ({ activeClassificador: async () => null }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: async () => null, getSyncState: async () => ({ sincronizadoEm: null, falha: null }) }))
vi.mock('@/features/conversations/services/conversation-preview', () => ({ contactConversationIds: async () => new Map() }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: async () => [], getVisibleCustomFields: async () => [] }))
vi.mock('@/features/clients/services/purchase-status-service', async (original) => ({ ...(await original<object>()), getPurchaseRules: async () => ({ empresa: { ativoMeses: 6, inativoMeses: 12 }, filiais: new Map() }) }))
vi.mock('@/features/clients/services/purchase-profile-service', async () => {
  const { DEFAULT_PURCHASE_PROFILE } = await import('@/features/clients/constants')
  return { getPurchaseProfile: async () => DEFAULT_PURCHASE_PROFILE }
})
vi.mock('@/features/marketing/services/journey-merge', () => ({ mergeContactMarketing: vi.fn(), mergeConversationJourney: vi.fn() }))
vi.mock('@/features/funnel/services/lead-link-service', () => ({ attachContactLeadToClient: mocks.attachLead }))

import { POST } from '@/app/api/[slug]/contacts/[contactId]/link/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const CONTACT = 'a0000000000000000000000a'
const novoCliente = { tipoPessoa: 'pj', documento: '11222333000181', razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: 'Curitiba', uf: 'PR', filialId: IDS.branch1, vendedorId: null, contatos: [] }
const link = () => POST(new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ novoCliente }) }), { params: Promise.resolve({ slug: 'acme', contactId: CONTACT }) })

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(mocks, { clients: [], saves: 0, afterSave: null, retries: 0, readsFail: false, conversation: { _id: 'conv-1', contactId: CONTACT, clientId: null, responsavelId: IDS.user }, contact: { _id: CONTACT, companyId: IDS.companyA, clientId: null, celular: '5541999990000' } })
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.attachLead.mockResolvedValue({ leadId: null, mesclado: false })
})

describe('vincular contato com cadastro rápido', () => {
  it('grava o cliente e o vínculo juntos, e só então audita e avisa', async () => {
    const res = await link()
    expect(res.status).toBe(200)
    expect(mocks.clients).toHaveLength(1)
    expect(mocks.contact).toMatchObject({ clientId: mocks.clients[0]!._id, principal: true })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Cliente', acao: 'CRIAR' }))
    expect(mocks.notifyTotal).toHaveBeenCalledTimes(1)
  })

  it('outra pessoa vincula o contato depois de o cadastro começar → 409 e nenhum cliente a mais', async () => {
    mocks.afterSave = () => { mocks.contact.clientId = 'cliente-de-outra-pessoa' }
    const res = await link()
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'ALREADY_LINKED' })
    expect(mocks.saves).toBe(1)
    expect(mocks.clients).toEqual([])
    expect(mocks.contact.clientId).toBe('cliente-de-outra-pessoa')
    expect(mocks.recordAudit).not.toHaveBeenCalled()
    expect(mocks.notifyTotal).not.toHaveBeenCalled()
    expect(mocks.attachLead).not.toHaveBeenCalled()
  })

  it('leitura da ficha falha depois de gravar → contato, conversa e lead ficam com o cliente', async () => {
    mocks.afterSave = () => { mocks.readsFail = true }
    const res = await link()
    expect(res.status).toBe(200)
    const clientId = mocks.clients[0]!._id
    expect(mocks.contact.clientId).toBe(clientId)
    expect(mocks.conversation).toMatchObject({ clientId, filialId: IDS.branch1 })
    expect(mocks.attachLead).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ contactId: CONTACT, client: expect.objectContaining({ _id: clientId, filialId: IDS.branch1 }) }))
    expect(await res.json()).toMatchObject({ data: { clientId, conversationId: 'conv-1' } })
  })

  it('transação refeita pelo banco: um cliente só, o da tentativa que valeu', async () => {
    mocks.retries = 1
    expect((await link()).status).toBe(200)
    expect(mocks.saves).toBe(2)
    expect(mocks.clients.map((item) => item._id)).toEqual(['cliente-1'])
    expect(mocks.contact.clientId).toBe('cliente-1')
    expect(mocks.recordAudit.mock.calls.filter(([entry]) => entry.entidade === 'Cliente')).toHaveLength(1)
  })

  it('empresa inexistente ou sem acesso → 404, sem cadastrar', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await link()).status).toBe(404)
    expect(mocks.saves).toBe(0)
  })
})
