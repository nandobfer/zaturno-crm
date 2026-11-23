import { beforeEach, describe, expect, it, vi } from 'vitest'
// Quadro do funil (ZC-29): o de fábrica; estes testes não exercitam a configuração.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  contacts: [] as Array<Record<string, unknown>>,
  openLeads: [] as Array<Record<string, unknown>>,
  branches: [] as Array<Record<string, unknown>>,
  createLead: vi.fn(),
  ensureContact: vi.fn(),
  leadUpdateOne: vi.fn(),
  recordLeadEvent: vi.fn(),
  recordAudit: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/company-members', () => ({
  listCompanyMembers: vi.fn(async () => [
    { id: '999999999999999999999999', nome: 'Eu', email: 'eu@acme.com', filiais: [] },
    { id: '333333333333333333333333', nome: 'Outro', email: 'outro@acme.com', filiais: [] },
  ]),
}))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(mocks.branches) } }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: {
    find: (filter: { documento?: { $in: string[] } }) => chain(filter.documento ? mocks.clients.filter((c) => filter.documento!.$in.includes(c.documento as string)) : mocks.clients),
  },
}))
vi.mock('@/lib/db/models/Contact', () => ({
  Contact: { find: (filter: { celular: { $in: string[] } }) => chain(mocks.contacts.filter((c) => filter.celular.$in.includes(c.celular as string))) },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: () => chain(mocks.openLeads), updateOne: mocks.leadUpdateOne } }))
vi.mock('@/features/funnel/services/lead-creation-service', () => ({ createLead: mocks.createLead }))
vi.mock('@/features/funnel/services/lead-manual-service', () => ({ ensureUnidentifiedContact: mocks.ensureContact }))
vi.mock('@/features/funnel/services/lead-access', () => ({ recordLeadEvent: mocks.recordLeadEvent, publishLeadAssigned: vi.fn(), publishLeadMoved: vi.fn() }))

import { POST as validateRoute } from '@/app/api/[slug]/leads/import/validate/route'
import { POST as importRoute } from '@/app/api/[slug]/leads/import/route'
import { parseStage } from '@/features/funnel/services/lead-import-service'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const request = (url: string, rows: unknown[]) => new NextRequest(url, { method: 'POST', body: JSON.stringify({ arquivoNome: 'leads.xlsx', rows }) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.branches = [{ _id: IDS.branch1, codigo: 'CWB' }]
  mocks.clients = [
    { _id: 'c1', documento: '11222333000181', razaoSocial: 'Transportes Exemplo', filialId: IDS.branch1, vendedorId: null, optOut: null },
    { _id: 'c2', documento: '11444777000161', razaoSocial: 'Já no Funil', filialId: IDS.branch1, vendedorId: null, optOut: null },
    { _id: 'c3', documento: '08070508000178', razaoSocial: 'Descadastrado', filialId: IDS.branch1, vendedorId: null, optOut: { em: new Date() } },
  ]
  mocks.contacts = [{ _id: 'ct-cli', clientId: 'c1', celular: '5541988887777' }]
  mocks.openLeads = [{ _id: 'l2', clientId: 'c2', etapa: 'venda_quente', responsavelId: null, interesse: 1, filialId: IDS.branch1, companyId: IDS.companyA }]
  mocks.createLead.mockResolvedValue({ created: true, lead: { _id: 'new' } })
  mocks.ensureContact.mockResolvedValue({ _id: 'ct-new', filialId: IDS.branch1 })
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
})

describe('etapa da planilha', () => {
  it('aceita rótulo com ou sem acento; vazio = padrão; outras etapas são inválidas', () => {
    expect(parseStage('Prospecção')).toBe('prospeccao')
    expect(parseStage('venda quente')).toBe('venda_quente')
    expect(parseStage('')).toBeNull()
    expect(parseStage('Convertido')).toBe('invalida')
  })
})

describe('POST /api/{slug}/leads/import/validate', () => {
  it('classifica cada linha como nova, atualização (etapa mantida) ou erro com motivo', async () => {
    const res = await validateRoute(
      request('http://x/api/acme/leads/import/validate', [
        { documento_cliente: '11.222.333/0001-81', etapa: 'Lead' },
        { documento_cliente: '11.444.777/0001-61', etapa: 'Prospecção', interesse: 4 },
        { nome: 'Maria', celular: '(41) 99999-0000', filial_codigo: 'CWB' },
        { documento_cliente: '99.999.999/0001-91' },
        { documento_cliente: '08.070.508/0001-78' },
        { nome: 'João', celular: '(41) 98888-7777', filial_codigo: 'CWB' },
        { documento_cliente: '11.222.333/0001-81', etapa: 'Convertido' },
        { nome: 'Ana', celular: '(41) 97777-6666' },
        { documento_cliente: '11.222.333/0001-81', responsavel_e_mail: 'ninguem@acme.com' },
      ]),
      params,
    )
    expect(res.status).toBe(200)
    const { data } = await res.json()
    const status = data.rows.map((row: { status: string }) => row.status)
    expect(status).toEqual(['nova', 'atualizacao', 'nova', 'erro', 'erro', 'erro', 'erro', 'erro', 'erro'])
    expect(data.rows[1].dados).toMatchObject({ etapaAtual: 'venda_quente', nome: 'Já no Funil' })
    expect(data.rows[3].motivo).toContain('Cliente não encontrado')
    expect(data.rows[4].motivo).toContain('opt-out')
    expect(data.rows[5].motivo).toContain('Transportes Exemplo')
    expect(data.rows[6].motivo).toContain('Etapa')
    expect(data.rows[7].motivo).toContain('filial')
    expect(data.rows[8].motivo).toContain('não tem acesso')
    expect(data.totais).toEqual({ nova: 2, atualizacao: 1, erro: 6 })
  })

  it('sem funnel.import (Vendedor) → 403; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['vendedor']))
    expect((await validateRoute(request('http://x', [{ nome: 'x' }]), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await validateRoute(request('http://x', [{ nome: 'x' }]), params)).status).toBe(404)
  })
})

describe('POST /api/{slug}/leads/import', () => {
  it('grava só as válidas: cria leads (cliente e temporário), atualiza o existente sem mudar etapa e audita', async () => {
    const res = await importRoute(
      request('http://x/api/acme/leads/import', [
        { documento_cliente: '11.222.333/0001-81', etapa: 'Lead' },
        { documento_cliente: '11.444.777/0001-61', etapa: 'Prospecção', interesse: 4 },
        { nome: 'Maria', celular: '(41) 99999-0000', filial_codigo: 'CWB' },
        { documento_cliente: '99.999.999/0001-91' },
      ]),
      params,
    )
    const { data } = await res.json()
    expect(data).toMatchObject({ criadas: 2, atualizadas: 1, recusadas: 1 })
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'lead', clientId: 'c1', origem: 'importacao' }))
    expect(mocks.ensureContact).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ nome: 'Maria', celular: '5541999990000', origem: 'importacao' }))
    expect(mocks.createLead).toHaveBeenCalledWith(expect.objectContaining({ etapa: 'prospeccao', contactId: 'ct-new' }))
    const [, update] = mocks.leadUpdateOne.mock.calls[0]!
    expect(update.$set).toEqual({ interesse: 4 })
    expect(mocks.recordLeadEvent).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'interesse', caminho: 'importacao' }))
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ImportacaoLeads', acao: 'IMPORTAR', companyId: IDS.companyA }))
  })
})
