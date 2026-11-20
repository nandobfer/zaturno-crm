import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  clientFindOne: vi.fn(),
  leadFind: vi.fn(),
  proposalFind: vi.fn(),
  quoteFind: vi.fn(),
  userFind: vi.fn(),
  branchFind: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(mocks.clientFindOne(...a)) } }))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { find: (...a: unknown[]) => chain(mocks.leadFind(...a)) } }))
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { find: (...a: unknown[]) => chain(mocks.proposalFind(...a)) } }))
vi.mock('@/lib/db/models/Quote', () => ({ Quote: { find: (...a: unknown[]) => chain(mocks.quoteFind(...a)) } }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: (...a: unknown[]) => chain(mocks.userFind(...a)) } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: (...a: unknown[]) => chain(mocks.branchFind(...a)), exists: vi.fn() } }))
vi.mock('@/features/proposals/pdf/render-proposal-pdf', () => ({ renderProposalPdf: vi.fn(), loadTemplateImage: vi.fn(), pdfBrandColor: () => '#000000' }))

import { GET } from '@/app/api/[slug]/clients/[id]/documents/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const CLIENT = 'c0000000000000000000000c'
const LEAD_NOW = '0000000000000000000000a1'
const LEAD_2025 = '0000000000000000000000a2'
const QUOTE = 'b0000000000000000000000b'
const OLD_QUOTE = 'b0000000000000000000000c'
const ACCEPTED = 'b0000000000000000000000d'
const DAY = 24 * 60 * 60 * 1000

const proposal = (over: Record<string, unknown>) => ({
  _id: 'p', companyId: IDS.companyA, leadId: LEAD_NOW, clientId: CLIENT, quoteId: QUOTE, numero: '000124', versao: 1,
  templateNome: 'Padrão', categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' }, texto: '', validadeDias: 7,
  validaAte: new Date(Date.now() + 5 * DAY), pagamento: 'PIX', itens: [], total: 1000, economia: 0, variaveis: {},
  pdf: { key: 'k', fileName: 'f.pdf', size: 1, sha256: 'x' }, status: 'emitida', substituidaEm: null, canceladaEm: null,
  resposta: { situacao: 'sem_resposta', origem: null, motivo: null, em: null, userId: null, userNome: null },
  envios: [], criadaPorId: IDS.user, criadaPorNome: 'Ana', createdAt: new Date(),
  ...over,
})

const item = (id: string, subtotal: number, aceito: boolean | null = null) => ({ _id: id, descricao: id, quantidade: 4, precoUnitario: subtotal / 4, subtotal, aceito })

const quote = (over: Record<string, unknown>) => ({
  _id: QUOTE, companyId: IDS.companyA, leadId: LEAD_NOW, clientId: CLIENT, codigo: 'COT-000002', status: 'aberta', itens: [item('i1', 1000)], total: 1000,
  filialVenda: { filialId: IDS.branch1, nome: 'Cambé', uf: 'PR' }, origem: null, envios: [], canceladaEm: null, cancelamentoOrigem: null,
  createdAt: new Date(Date.now() - DAY), createdBy: 'auth_ana',
  ...over,
})

const req = () => new NextRequest('http://localhost/api/acme/clients/x/documents')
const params = { params: Promise.resolve({ slug: 'acme', id: CLIENT }) }

const ctxWithout = (...keys: string[]) =>
  buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [makeRoleRow('diretoria', { permissoes: makeRoleRow('diretoria').permissoes.filter((key: string) => !keys.includes(key)) })] })), makeCompany())!

/** Quote.find: por lead (lista), por _id (origens das propostas) ou aceitas da conversão. */
function quotesBy(rows: { list?: unknown[]; origins?: unknown[]; accepted?: unknown[] }) {
  mocks.quoteFind.mockImplementation((filter: Record<string, unknown>) => {
    if (filter.status === 'aceita') return rows.accepted ?? []
    if (filter._id) return rows.origins ?? []
    return rows.list ?? []
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.clientFindOne.mockReturnValue({ _id: CLIENT, companyId: IDS.companyA, filialId: IDS.branch1 })
  mocks.leadFind.mockReturnValue([{ _id: LEAD_NOW, etapa: 'negociacao' }, { _id: LEAD_2025, etapa: 'convertido' }])
  mocks.userFind.mockReturnValue([{ authId: 'auth_ana', nome: 'Ana' }])
  mocks.branchFind.mockReturnValue([{ _id: IDS.branch1, nome: 'Cambé' }, { _id: IDS.branch2, nome: 'Londrina' }])
  mocks.proposalFind.mockReturnValue([])
  quotesBy({ origins: [{ _id: QUOTE, status: 'aberta', itensAlteradosEm: null, codigo: 'COT-000002', leadId: LEAD_NOW }, { _id: OLD_QUOTE, status: 'aberta', itensAlteradosEm: null, codigo: 'COT-000001', leadId: LEAD_2025 }] })
})

describe('GET /api/{slug}/clients/{id}/documents', () => {
  it('lista os documentos de todos os leads do cliente com a versão vigente calculada (critério 3)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.proposalFind.mockReturnValue([
      proposal({ _id: 'a', versao: 2, createdAt: new Date(Date.now() - 1000) }),
      proposal({ _id: 'b', versao: 1, substituidaEm: new Date(), createdAt: new Date(Date.now() - 2 * DAY) }),
      proposal({ _id: 'c', leadId: LEAD_2025, quoteId: OLD_QUOTE, numero: '000120', createdAt: new Date('2025-05-01'), resposta: { situacao: 'reprovada', origem: 'manual', motivo: 'Preço acima do esperado', em: new Date('2025-05-10'), userId: IDS.user, userNome: 'Maria' } }),
    ])
    const response = await GET(req(), params)
    expect(response.status).toBe(200)
    const body = await response.json()
    const proposals = body.data.filter((doc: { tipo: string }) => doc.tipo === 'proposta')
    expect(proposals.map((doc: { id: string }) => doc.id)).toEqual(['a', 'b', 'c'])
    expect(proposals[0]).toMatchObject({ atual: true, substituida: false, leadId: LEAD_NOW, cancelamento: null })
    expect(proposals[1]).toMatchObject({ atual: false, substituida: true })
    expect(proposals[2]).toMatchObject({ leadId: LEAD_2025, resposta: { situacao: 'reprovada', por: 'Maria' } })
    const [filter] = mocks.proposalFind.mock.calls[0] as [Record<string, unknown>]
    expect(filter).toMatchObject({ clientId: CLIENT, leadId: { $in: [LEAD_NOW, LEAD_2025] } })
    expect(String(filter.companyId)).toBe(IDS.companyA)
  })

  it('CA-01 (regressão #123): lista a cotação aceita (só itens aceitos) e a proposta cancelada com a causa', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.leadFind.mockReturnValue([{ _id: LEAD_NOW, etapa: 'convertido' }])
    const conversionAt = new Date('2026-10-20T20:12:00Z')
    const accepted = quote({ _id: ACCEPTED, codigo: 'COT-000001', status: 'aceita', aceitaEm: conversionAt, origem: 'agente', createdAt: new Date('2026-10-20T19:50:00Z'), total: 6395.6, itens: [item('h', 6395.6), item('t', 5967.6, false)], envios: [{ _id: 's1', status: 'entregue', contatoNome: 'Letícia', em: new Date('2026-10-20T20:06:00Z'), userId: null, userNome: null, validaAte: new Date('2026-10-27T20:06:00Z') }] })
    const cancelled = quote({ createdAt: new Date('2026-10-20T20:00:00Z'), status: 'cancelada', canceladaEm: conversionAt, cancelamentoOrigem: 'conversao', canceladaPor: { userId: null, nome: 'Letícia' } })
    quotesBy({ list: [accepted, cancelled], origins: [cancelled], accepted: [{ _id: ACCEPTED, leadId: LEAD_NOW, codigo: 'COT-000001', aceitaEm: conversionAt }] })
    mocks.proposalFind.mockReturnValue([proposal({ _id: 'p1', numero: '000001', total: 6319.6, canceladaEm: conversionAt, createdAt: new Date('2026-10-20T20:10:00Z') })])

    const body = await (await GET(req(), params)).json()
    const cot = body.data.find((doc: { id: string }) => doc.id === ACCEPTED)
    expect(cot).toMatchObject({ tipo: 'cotacao', codigo: 'COT-000001', situacao: 'aprovada', total: 6395.6, itens: 2, montadaPeloAgente: true, criadaPor: 'Agente Vendedor', filialNome: 'Cambé', ultimoEnvio: { id: 's1', status: 'entregue' } })
    // Colunas da tabela: envio pelo agente, com a validade do envio.
    expect(cot).toMatchObject({ documentoKey: `cotacao:${ACCEPTED}`, enviadaEm: '2026-10-20T20:06:00.000Z', vencimento: '2026-10-27T20:06:00.000Z', responsavelNome: 'Agente Vendedor', naoEnviada: false })
    expect(body.data.find((doc: { id: string }) => doc.id === QUOTE)).toMatchObject({ situacao: 'cancelada', cancelamento: { origem: 'conversao', por: 'Letícia', cotacaoAceita: 'COT-000001' } })
    expect(body.data.find((doc: { id: string }) => doc.id === 'p1')).toMatchObject({ tipo: 'proposta', cancelada: true, cancelamento: { cotacao: 'COT-000002', origem: 'conversao', cotacaoAceita: 'COT-000001' } })
    // Mais recentes primeiro, cotações e propostas misturadas.
    expect(body.data.map((doc: { id: string }) => doc.id)).toEqual(['p1', QUOTE, ACCEPTED])
    const [quoteFilter] = mocks.quoteFind.mock.calls[0] as [Record<string, unknown>]
    expect(quoteFilter).toMatchObject({ clientId: CLIENT, leadId: { $in: [LEAD_NOW] } })
    expect(String(quoteFilter.companyId)).toBe(IDS.companyA)
  })

  it('CA-02: cotação aberta de lead Perdido vem como Reprovada com o motivo; cotação antiga sem filial da venda usa a do cliente', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.leadFind.mockReturnValue([{ _id: LEAD_NOW, etapa: 'perdido', motivoPerda: 'Comprou de concorrente' }])
    quotesBy({ list: [quote({ filialVenda: null, createdBy: 'auth_ana' })] })
    const [doc] = (await (await GET(req(), params)).json()).data
    expect(doc).toMatchObject({ situacao: 'reprovada', motivoPerda: 'Comprou de concorrente', filialNome: 'Cambé', criadaPor: 'Ana', ultimoEnvio: null })
    // Nunca enviada: sem data de envio nem vencimento; vendedor = quem criou.
    expect(doc).toMatchObject({ enviadaEm: null, vencimento: null, responsavelNome: 'Ana', naoEnviada: true })
  })

  it('envio com falha não conta como enviado; o último envio que chegou vale para data, vencimento e vendedor', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const ok = { _id: 's1', status: 'lida', contatoNome: 'Letícia', em: new Date('2026-10-18T12:00:00Z'), userId: IDS.user, userNome: 'Maria', validaAte: new Date('2026-10-25T12:00:00Z') }
    const failed = { ...ok, _id: 's2', status: 'falha', em: new Date('2026-10-19T12:00:00Z'), userNome: 'João' }
    quotesBy({ list: [quote({ envios: [ok, failed] })] })
    const [doc] = (await (await GET(req(), params)).json()).data
    expect(doc).toMatchObject({ ultimoEnvio: { id: 's1' }, enviadaEm: '2026-10-18T12:00:00.000Z', vencimento: '2026-10-25T12:00:00.000Z', responsavelNome: 'Maria', naoEnviada: false })
  })

  it('proposta: filial gravada nela, versões agrupadas pela cotação de origem, vendedor de quem enviou (ou gerou)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const send = { _id: 'e1', contatoNome: 'Letícia', telefone: '1', tipo: 'documento', status: 'entregue', conversationId: 'c', messageId: 'm', em: new Date('2026-10-20T12:00:00Z'), userId: IDS.user, userNome: 'Maria' }
    mocks.proposalFind.mockReturnValue([
      proposal({ _id: 'a', versao: 2, filialId: IDS.branch2, envios: [send] }),
      // `createdAt` explícito: a ordem da lista é por `criadaEm` desc, e dois `new Date()`
      // seguidos podem cair em milissegundos diferentes sob carga, invertendo as versões.
      proposal({ _id: 'b', versao: 1, filialId: null, substituidaEm: new Date(), createdAt: new Date(Date.now() - 60_000) }),
    ])
    const body = await (await GET(req(), params)).json()
    const [v2, v1] = body.data.filter((doc: { tipo: string }) => doc.tipo === 'proposta')
    expect(v2).toMatchObject({ documentoKey: `proposta:${QUOTE}`, filialNome: 'Londrina', enviadaEm: '2026-10-20T12:00:00.000Z', responsavelNome: 'Maria', naoEnviada: false })
    expect(v1).toMatchObject({ documentoKey: `proposta:${QUOTE}`, filialNome: null, enviadaEm: null, responsavelNome: 'Ana', naoEnviada: true })
    expect(v2.vencimento).toBe(v2.validaAte)
  })

  it('código da aceita omitido quando o lead dela está fora do escopo de cotações de quem vê', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWithout('quotes.view'))
    const conversionAt = new Date('2026-10-20T20:12:00Z')
    quotesBy({ origins: [{ _id: QUOTE, leadId: LEAD_NOW, codigo: 'COT-000002', status: 'cancelada', canceladaEm: conversionAt, cancelamentoOrigem: 'conversao' }], accepted: [{ _id: ACCEPTED, leadId: LEAD_NOW, codigo: 'COT-000001', aceitaEm: conversionAt }] })
    mocks.proposalFind.mockReturnValue([proposal({ _id: 'p1', canceladaEm: conversionAt })])
    const body = await (await GET(req(), params)).json()
    expect(body.data).toHaveLength(1)
    expect(body.data[0].cancelamento).toMatchObject({ cotacao: 'COT-000002', origem: 'conversao', cotacaoAceita: null })
  })

  it('CA-06: só proposals.view não traz cotações; só quotes.view não traz propostas', async () => {
    mocks.requireCompany.mockResolvedValueOnce(ctxWithout('quotes.view'))
    quotesBy({ list: [quote({})] })
    mocks.proposalFind.mockReturnValue([proposal({ _id: 'a' })])
    let body = await (await GET(req(), params)).json()
    expect(body.data.map((doc: { tipo: string }) => doc.tipo)).toEqual(['proposta'])

    mocks.requireCompany.mockResolvedValueOnce(ctxWithout('proposals.view'))
    body = await (await GET(req(), params)).json()
    expect(body.data.map((doc: { tipo: string }) => doc.tipo)).toEqual(['cotacao'])
  })

  it('só leads no escopo do vendedor (filial e carteira)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.leadFind.mockReturnValue([])
    const response = await GET(req(), params)
    expect((await response.json()).data).toEqual([])
    const [leadFilter] = mocks.leadFind.mock.calls[0] as [Record<string, unknown>]
    expect(leadFilter).toMatchObject({ clientId: CLIENT })
    expect(String(leadFilter.companyId)).toBe(IDS.companyA)
    expect(JSON.stringify(leadFilter)).toContain('responsavelId')
    expect(JSON.stringify(leadFilter)).toContain('filialId')
    expect(mocks.proposalFind).not.toHaveBeenCalled()
  })

  it('CA-09: cliente fora da carteira/filial ou de outra empresa → 404 genérica', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.clientFindOne.mockReturnValue(null)
    const response = await GET(req(), params)
    expect(response.status).toBe(404)
    expect(mocks.proposalFind).not.toHaveBeenCalled()
    expect(mocks.quoteFind).not.toHaveBeenCalled()
  })

  it('slug inexistente ou sem acesso → 404; sem proposals.view e quotes.view → 403; sem clients.view → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await GET(req(), params)).status).toBe(404)

    mocks.requireCompany.mockResolvedValueOnce(ctxWithout('proposals.view', 'quotes.view'))
    expect((await GET(req(), params)).status).toBe(403)

    mocks.requireCompany.mockResolvedValueOnce(ctxWithout('clients.view'))
    expect((await GET(req(), params)).status).toBe(403)
    expect(mocks.proposalFind).not.toHaveBeenCalled()
    expect(mocks.quoteFind).not.toHaveBeenCalled()
  })
})
