import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  client: vi.fn(),
  contacts: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  visibleIds: [] as string[],
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: vi.fn(async () => new Map([['888888888888888888888888', 'Carla Lima']])) }))
// ZC-37: a nova conversa resolve o número de envio; aqui só a regra de cada contato importa.
vi.mock('@/features/whatsapp/numbers/credentials', () => ({
  resolveCompanyNumber: vi.fn(async (_companyId: string, numberId?: string | null) => ({ ok: true, number: { id: numberId ?? 'd0d0d0d0d0d0d0d0d0d0d0d0' } })),
  listActiveNumbers: vi.fn(async () => [{ _id: 'd0d0d0d0d0d0d0d0d0d0d0d0', ativo: true }]),
  findCompanyNumberDoc: vi.fn(async () => null),
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: () => chain(mocks.client()) } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain(mocks.contacts) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: () => chain({ nome: 'Matriz' }) } }))
vi.mock('@/lib/db/models/Conversation', () => ({
  Conversation: {
    // Com `_id`: a consulta no escopo de quem vê (só as visíveis).
    find: (filter: { _id?: unknown }) => chain(filter._id ? mocks.conversations.filter((item) => mocks.visibleIds.includes(String(item._id))) : mocks.conversations),
  },
}))

import { GET } from '@/app/api/[slug]/clients/[id]/conversation-contacts/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const CLIENT = 'c0000000000000000000000c'
const OTHER = '888888888888888888888888'
const params = { params: Promise.resolve({ slug: 'acme', id: CLIENT }) }
const get = () => GET(new NextRequest('http://x'), params)
const contact = (id: string, over: Record<string, unknown> = {}) => ({ _id: id, companyId: IDS.companyA, clientId: CLIENT, nome: `Contato ${id}`, cargo: 'Compras', celular: '5541999990000', whatsappValido: true, telefone: null, optOutEm: null, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.client.mockReturnValue({ _id: CLIENT, companyId: IDS.companyA, optOut: null })
  mocks.contacts = []
  mocks.conversations = []
  mocks.visibleIds = []
})

describe('GET /api/{slug}/clients/{id}/conversation-contacts', () => {
  it('slug inexistente/sem acesso → 404; sem permissão de template → 403; cliente fora do escopo → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    const ctx = companyCtx(['gerente'])
    mocks.requireCompany.mockResolvedValueOnce({ ...ctx, can: (key: string) => key !== 'conversations.send_template' && ctx.can(key as never) })
    expect((await get()).status).toBe(403)
    mocks.client.mockReturnValue(null)
    expect((await get()).status).toBe(404)
  })

  it('cada contato vem com a regra: sem WhatsApp, template, outro atendente visível ou fora do escopo', async () => {
    mocks.contacts = [
      contact('k1'),
      contact('k2', { celular: null, whatsappValido: false, telefone: '554533334444' }),
      contact('k3'),
      contact('k4'),
    ]
    mocks.conversations = [
      { _id: 'v3', contactId: 'k3', responsavelId: OTHER, bolsaoDesde: null, janelaExpiraEm: null },
      { _id: 'v4', contactId: 'k4', responsavelId: OTHER, bolsaoDesde: null, janelaExpiraEm: null },
    ]
    mocks.visibleIds = ['v3']
    const body = await (await get()).json()
    const byId = Object.fromEntries((body.data.contatos as Array<{ id: string }>).map((item) => [item.id, item]))
    expect(byId.k1).toMatchObject({ acao: 'template', habilitado: true, conversa: null })
    expect(byId.k2).toMatchObject({ acao: 'bloqueado', motivo: 'Sem WhatsApp — só telefone fixo' })
    expect(byId.k3).toMatchObject({ acao: 'abrir_conversa', motivo: 'Em atendimento com Carla Lima', conversa: { id: 'v3', responsavel: 'outro', responsavelNome: 'Carla Lima' } })
    expect(byId.k4).toMatchObject({ acao: 'bloqueado', motivo: 'Contato em atendimento por outra pessoa', conversa: { id: null, responsavelNome: null } })
  })

  it('traz os dados do cliente para as origens do template (cliente, vendedor e filial)', async () => {
    mocks.client.mockReturnValue({ _id: CLIENT, companyId: IDS.companyA, optOut: null, razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: 'Curitiba', uf: 'PR', vendedorId: OTHER, filialId: IDS.branch1 })
    const body = await (await get()).json()
    expect(body.data.cliente).toEqual({ razaoSocial: 'Transportes Exemplo', nomeFantasia: null, cidade: 'Curitiba', uf: 'PR', vendedor: 'Carla Lima', filial: 'Matriz' })
  })

  it('cliente em opt-out: todos os contatos bloqueados', async () => {
    mocks.client.mockReturnValue({ _id: CLIENT, companyId: IDS.companyA, optOut: { em: new Date(), motivo: 'manual' } })
    mocks.contacts = [contact('k1')]
    const body = await (await get()).json()
    expect(body.data.clientOptOut).toBe(true)
    expect(body.data.contatos[0]).toMatchObject({ optOut: true, acao: 'bloqueado' })
  })
})
