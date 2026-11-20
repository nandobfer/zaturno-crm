import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  client: { findOne: vi.fn(), updateOne: vi.fn(), exists: vi.fn() },
  contactUpdate: vi.fn(),
  leadUpdate: vi.fn(),
  conversationUpdate: vi.fn(),
  branch: { findOne: vi.fn(), find: vi.fn() },
  recordAudit: vi.fn(),
  publish: vi.fn(),
  names: vi.fn(async () => new Map<string, string>()),
  audit: vi.fn(),
  contacts: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (c: string, f: string) => `private-company-${c}-branch-${f}` }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.client.findOne(...a)), updateOne: mocks.client.updateOne, exists: mocks.client.exists } }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { updateMany: mocks.contactUpdate, find: (...a: unknown[]) => chain(mocks.contacts(...a)) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { updateMany: mocks.leadUpdate } }))
vi.mock('@/lib/db/models/Conversation', () => ({ Conversation: { updateMany: mocks.conversationUpdate } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { findOne: (...a: unknown[]) => chain(mocks.branch.findOne(...a)), find: (...a: unknown[]) => chain(mocks.branch.find(...a)) } }))
vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { find: (...a: unknown[]) => chain(mocks.audit(...a)) } }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: mocks.names }))

import { PATCH } from '@/app/api/[slug]/clients/[id]/branch/route'
import { GET as historyRoute } from '@/app/api/[slug]/clients/[id]/history/route'
import { describeAuditEntry } from '@/features/clients/services/client-history-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const CLIENT = 'c0000000000000000000000c'
const params = (slug = 'acme') => ({ params: Promise.resolve({ slug, id: CLIENT }) })
const patch = (body: unknown) => new NextRequest(`http://x/api/acme/clients/${CLIENT}/branch`, { method: 'PATCH', body: JSON.stringify(body) })
const MOTIVO = 'Cliente passou a comprar na loja de Toledo'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
  mocks.client.findOne.mockReturnValue({ _id: CLIENT, companyId: IDS.companyA, filialId: IDS.branch1, vendedorId: null, filialHistorico: [] })
  mocks.branch.findOne.mockReturnValue({ _id: IDS.branch2, nome: 'Toledo' })
  mocks.branch.find.mockReturnValue([{ _id: IDS.branch1, nome: 'Cascavel' }, { _id: IDS.branch2, nome: 'Toledo' }])
  mocks.contactUpdate.mockResolvedValue({ modifiedCount: 2 })
  mocks.leadUpdate.mockResolvedValue({ modifiedCount: 3 })
  mocks.conversationUpdate.mockResolvedValue({ modifiedCount: 1 })
  mocks.contacts.mockReturnValue([])
  mocks.audit.mockReturnValue([])
})

describe('PATCH /api/{slug}/clients/{id}/branch', () => {
  it('slug inexistente ou sem acesso → 404 genérica', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: MOTIVO }), params('nao-existe'))).status).toBe(404)
    expect(mocks.client.updateOne).not.toHaveBeenCalled()
  })

  it('Vendedor não troca a filial (403); Diretoria e Gerente podem', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: MOTIVO }), params())).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: MOTIVO }), params())).status).toBe(200)
  })

  it('Gerente leva o cliente da filial dele para outra (fora do escopo dele): leads, conversas e contatos vão junto, com histórico, auditoria e tempo real', async () => {
    const res = await PATCH(patch({ filialId: IDS.branch2, motivo: `  ${MOTIVO}  ` }), params())
    expect(res.status).toBe(200)
    // Só a nova filial: o cliente saiu do escopo do Gerente (a ficha dele daria 404).
    expect((await res.json()).data).toEqual({ id: CLIENT, filialId: IDS.branch2, filialNome: 'Toledo' })
    const [filter, update] = mocks.client.updateOne.mock.calls[0]!
    expect(filter).toMatchObject({ _id: CLIENT, companyId: IDS.companyA })
    expect(String(update.$set.filialId)).toBe(IDS.branch2)
    expect(update.$push.filialHistorico).toMatchObject({ de: IDS.branch1, motivo: MOTIVO })
    expect(String(update.$push.filialHistorico.porId)).toBe(IDS.user)
    for (const fn of [mocks.contactUpdate, mocks.leadUpdate, mocks.conversationUpdate]) {
      expect(fn.mock.calls[0]![0]).toMatchObject({ companyId: IDS.companyA, clientId: CLIENT })
      expect(String(fn.mock.calls[0]![1].$set.filialId)).toBe(IDS.branch2)
    }
    expect(mocks.recordAudit.mock.calls[0]![0]).toMatchObject({ entidade: 'Cliente', acao: 'MOVER', antes: { filialId: IDS.branch1 }, depois: { filialId: IDS.branch2, motivo: MOTIVO, leads: 3, conversas: 1 } })
    expect(mocks.publish.mock.calls.map(([event]) => event.event)).toEqual(['client-updated', 'lead-updated', 'conversation-updated'])
    expect(mocks.publish.mock.calls[0]![0]).toMatchObject({ filialId: IDS.branch2, extraChannels: [`private-company-${IDS.companyA}-branch-${IDS.branch1}`] })
  })

  it('cliente fora do escopo → 404; mesma filial → 409; filial inativa ou de outra empresa → 400; motivo curto → 400', async () => {
    mocks.client.findOne.mockReturnValueOnce(null)
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: MOTIVO }), params())).status).toBe(404)
    const same = await PATCH(patch({ filialId: IDS.branch1, motivo: MOTIVO }), params())
    expect(same.status).toBe(409)
    expect((await same.json()).code).toBe('SAME_BRANCH')
    mocks.branch.findOne.mockReturnValueOnce(null)
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: MOTIVO }), params())).status).toBe(400)
    expect((await PATCH(patch({ filialId: IDS.branch2, motivo: 'curto' }), params())).status).toBe(400)
    expect(mocks.client.updateOne).not.toHaveBeenCalled()
  })
})

describe('Histórico de alterações', () => {
  const names = { branches: new Map([[IDS.branch1, 'Cascavel'], [IDS.branch2, 'Toledo']]), users: new Map([[IDS.user, 'Ana']]) }

  it('descreve cadastro, dados (com filial e vendedor pelo nome), opt-out e contatos', () => {
    expect(describeAuditEntry({ entidade: 'Cliente', acao: 'CRIAR' }, names)?.titulo).toBe('Cliente cadastrado')
    expect(describeAuditEntry({ entidade: 'Cliente', acao: 'ATUALIZAR', dadosAnteriores: { cidade: 'Cascavel', vendedorId: null }, dadosNovos: { cidade: 'Toledo', vendedorId: IDS.user } }, names)?.alteracoes).toEqual([
      { campo: 'Cidade', de: 'Cascavel', para: 'Toledo' },
      { campo: 'Vendedor', de: null, para: 'Ana' },
    ])
    expect(describeAuditEntry({ entidade: 'Cliente', acao: 'OPT_OUT', dadosNovos: { motivo: 'descadastro' } }, names)?.titulo).toMatch(/^Opt-out/)
    expect(describeAuditEntry({ entidade: 'Contato', acao: 'CRIAR', dadosNovos: { nome: 'João' } }, names)?.titulo).toBe('Contato adicionado: João')
    expect(describeAuditEntry({ entidade: 'Contato', acao: 'ATUALIZAR', dadosAnteriores: { arquivadoEm: null }, dadosNovos: { arquivadoEm: new Date() } }, names)?.titulo).toBe('Contato arquivado')
  })

  it('junta as trocas de filial (permanentes, com o motivo) com a auditoria, do mais recente ao mais antigo; a troca não sai duplicada da auditoria', async () => {
    mocks.names.mockResolvedValue(new Map([[IDS.user, 'Ana']]))
    mocks.client.findOne.mockReturnValue({
      _id: CLIENT,
      companyId: IDS.companyA,
      filialId: IDS.branch2,
      filialHistorico: [{ de: IDS.branch1, para: IDS.branch2, em: new Date('2026-10-05T12:00:00Z'), porId: IDS.user, motivo: MOTIVO }],
    })
    mocks.audit.mockReturnValue([
      { _id: 'a2', entidade: 'Cliente', acao: 'ATUALIZAR', userId: IDS.user, timestamp: new Date('2026-10-08T12:00:00Z'), dadosAnteriores: { cidade: 'A' }, dadosNovos: { cidade: 'B' } },
      { _id: 'a1', entidade: 'Cliente', acao: 'CRIAR', userId: IDS.user, timestamp: new Date('2026-10-01T12:00:00Z'), dadosNovos: {} },
    ])
    const res = await historyRoute(new NextRequest(`http://x/api/acme/clients/${CLIENT}/history`), params())
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.map((entry: { titulo: string }) => entry.titulo)).toEqual(['Dados alterados', 'Filial alterada', 'Cliente cadastrado'])
    expect(data[1]).toMatchObject({ por: 'Ana', motivo: MOTIVO, alteracoes: [{ campo: 'Filial', de: 'Cascavel', para: 'Toledo' }] })
    expect(JSON.stringify(mocks.audit.mock.calls[0]![0])).toContain('"acao":{"$ne":"MOVER"}')
  })
})
