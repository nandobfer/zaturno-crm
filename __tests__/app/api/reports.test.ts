// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  team: vi.fn(),
  results: vi.fn(),
  uploadFile: vi.fn(),
  getFileUrl: vi.fn(async (key: string) => `https://s3.exemplo/${key}?assinada`),
  deleteFile: vi.fn(),
  created: [] as Array<Record<string, unknown>>,
  stored: null as Record<string, unknown> | null,
  findOne: vi.fn(),
  audit: vi.fn(),
  branches: [] as Array<{ _id: string; nome: string }>,
  createFails: false,
  members: new Map<string, string>(),
  campaignReport: vi.fn(),
  listOpportunities: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile, getFileUrl: mocks.getFileUrl, deleteFile: mocks.deleteFile, getFileBuffer: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/ReportFile', () => ({
  ReportFile: {
    create: async (doc: Record<string, unknown>) => {
      if (mocks.createFails) throw new Error('banco fora')
      mocks.created.push(doc)
      return doc
    },
    findOne: (filter: Record<string, unknown>) => (mocks.findOne(filter), { lean: async () => mocks.stored }),
  },
}))
const chain = (value: unknown) => ({ select: () => ({ lean: async () => value }) })
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(mocks.branches) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/Region', () => ({ Region: { find: () => chain([]) } }))
vi.mock('@/features/users/services/company-members', () => ({ memberNames: async () => mocks.members }))
vi.mock('@/features/dashboard/services/campaign-report', () => ({ campaignReport: mocks.campaignReport }))
vi.mock('@/features/classificador/services/opportunities-service', () => ({ listOpportunities: mocks.listOpportunities }))
vi.mock('@/features/dashboard/services/team', () => ({ team: mocks.team }))
vi.mock('@/features/dashboard/services/results', () => ({ results: mocks.results }))
// Rótulos das etapas nos relatórios (ZC-29): o quadro de fábrica, sem banco.
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())
// Identidade real é coberta em report-branding.test; aqui, empresa sem logo (com o aviso que a resposta leva).
vi.mock('@/features/reports/services/report-branding', () => ({
  resolveReportBranding: async () => ({ empresaNome: 'Acme', corPrimaria: '#0B57C4', corSecundaria: '#0B57C4', logoEmpresa: null, capa: null, logoZaturno: null, avisos: ['A empresa não tem logo cadastrado; usei o nome da empresa no lugar.'] }),
}))

import { POST } from '@/app/api/[slug]/reports/pdf/route'
import { GET as downloadRoute } from '@/app/api/[slug]/reports/[id]/download/route'
import { GET as teamRoute } from '@/app/api/[slug]/dashboard/team/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { REPORT_AUDIT_ENTITY } from '@/features/reports/constants'
import { buildReportModel } from '@/features/reports/services/report-data'
import { companyCtx, IDS } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const post = (body: unknown) => new NextRequest('http://x/api/acme/reports/pdf', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const REPORT_ID = 'cccccccccccccccccccccccc'
const download = (id = REPORT_ID) => downloadRoute(new NextRequest(`http://x/api/acme/reports/${id}/download?download=1`), { params: Promise.resolve({ slug: 'acme', id }) })

const teamDto = {
  cards: { aguardando: { total: 5, itens: [] }, sla_estourado: { total: 2, itens: [] }, sem_responsavel: { total: 0, itens: [] }, abandonadas: { total: 0, itens: [] }, paradas: { total: 1, itens: [] } },
  vendedores: [{ id: 'a', nome: 'Ana', filiais: ['Centro'], conversas: 4, aguardando: 2, slaEstourado: 1, leadsAtivos: 3, emCotacao: 1 }],
  leadsSemResponsavel: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.created = []
  mocks.stored = null
  mocks.branches = [{ _id: IDS.branch1, nome: 'Centro' }]
  mocks.createFails = false
  mocks.members = new Map()
  mocks.campaignReport.mockResolvedValue({ campanha: null, relatorio: null, vigencia: null, periodo: null, indicadoresVolume: [], ranking: null, metas: [], agente: null })
  mocks.team.mockResolvedValue(teamDto)
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
})

describe('POST /api/{slug}/reports/pdf', () => {
  it('gera o PDF, guarda na pasta da empresa, registra, audita e devolve resumo, avisos e arquivo', async () => {
    const res = await POST(post({ relatorio: 'time', periodo: '30d', filial: [IDS.branch1], pedido: 'relatório do time' }), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.relatorio).toMatchObject({ tipo: 'time', titulo: 'Desempenho do time', avisos: ['A empresa não tem logo cadastrado; usei o nome da empresa no lugar.'] })
    expect(data.arquivo).toMatchObject({ contentType: 'application/pdf' })
    expect(data.arquivo.nome).toMatch(/^desempenho-do-time-\d{4}-\d{2}-\d{2}\.pdf$/)
    expect(data.arquivo.url).toContain('assinada')

    const [key, buffer, type] = mocks.uploadFile.mock.calls[0]!
    expect(key).toMatch(new RegExp(`^companies/${IDS.companyA}/reports/[a-f0-9]{24}/desempenho-do-time-`))
    expect((buffer as Buffer).subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(type).toBe('application/pdf')

    expect(mocks.created[0]).toMatchObject({ companyId: IDS.companyA, userId: IDS.user, tipo: 'time', origem: 'interface', filtros: [{ rotulo: 'Filiais', valor: 'Centro' }] })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: REPORT_AUDIT_ENTITY, acao: 'CRIAR' }))
    // A auditoria leva os metadados, nunca os dados do relatório.
    expect(JSON.stringify(mocks.audit.mock.calls[0]![0])).not.toContain('Ana')
  }, 30_000)

  it('mesmo filtro, mesmo número: o relatório chama o serviço com a query da rota do dashboard', async () => {
    await teamRoute(new NextRequest(`http://x/api/acme/dashboard/team?periodo=7d&filial=${IDS.branch1}`), params)
    await POST(post({ relatorio: 'time', periodo: '7d', filial: [IDS.branch1] }), params)
    const [[, fromDashboard], [, fromReport]] = mocks.team.mock.calls
    expect(fromReport).toEqual(fromDashboard)
  }, 30_000)

  it('falha ao guardar no storage → 503, sem registro nem auditoria', async () => {
    mocks.uploadFile.mockRejectedValueOnce(new Error('S3 fora'))
    const res = await POST(post({ relatorio: 'time' }), params)
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe('REPORT_STORAGE_UNAVAILABLE')
    expect(mocks.created).toHaveLength(0)
    expect(mocks.audit).not.toHaveBeenCalled()
  }, 30_000)

  it('falha ao registrar → 500 e o PDF já enviado é apagado (sem arquivo órfão)', async () => {
    mocks.createFails = true
    const res = await POST(post({ relatorio: 'time' }), params)
    expect(res.status).toBe(500)
    expect((await res.json()).code).toBe('REPORT_REGISTER_FAILED')
    const [key] = mocks.uploadFile.mock.calls[0]!
    expect(mocks.deleteFile).toHaveBeenCalledWith(key)
    expect(mocks.audit).not.toHaveBeenCalled()
  }, 30_000)

  it('vendedor de outra empresa não tem o nome revelado no cabeçalho', async () => {
    const own = 'eeeeeeeeeeeeeeeeeeeeeeee'
    const other = 'ffffffffffffffffffffffff'
    mocks.members = new Map([[own, 'Ana Ribeiro']])
    const res = await POST(post({ relatorio: 'relatorio_campanha', vendedor: [own, other] }), params)
    expect(res.status).toBe(200)
    expect(mocks.created[0]!.filtros).toContainEqual({ rotulo: 'Vendedores', valor: 'Ana Ribeiro, não encontrado' })
  }, 30_000)

  it('sem a permissão da área do relatório → 403 com mensagem clara', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    for (const relatorio of ['time', 'resultados']) {
      const res = await POST(post({ relatorio }), params)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('Seu perfil não permite gerar esse relatório.')
    }
    expect(mocks.team).not.toHaveBeenCalled()
    expect(mocks.results).not.toHaveBeenCalled()
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('personalizado não exige permissão de área (os dados já passaram pelas outras ferramentas)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await POST(post({ relatorio: 'personalizado', titulo: 'Clientes em risco', secoes: [{ tipo: 'texto', texto: 'Três clientes sem compra há 90 dias.' }] }), params)
    expect(res.status).toBe(200)
  }, 30_000)

  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await POST(post({ relatorio: 'time' }), params)).status).toBe(404)
  })

  it('entrada inválida → 400', async () => {
    expect((await POST(post({ relatorio: 'inexistente' }), params)).status).toBe(400)
    expect((await POST(post({ relatorio: 'personalizado', titulo: 'Sem seções', secoes: [] }), params)).status).toBe(400)
  })
})

describe('relatório de oportunidades do Classificador', () => {
  it('lê todas as páginas e os indicadores vêm dos totais do serviço, não das linhas carregadas', async () => {
    const row = (id: string, recompra: 'momento' | 'atrasado') => ({ id, razaoSocial: `Cliente ${id}`, classe: null, nota: 50, recompra, vendedorNome: null, filialNome: null, ultimaCompraEm: null, frequenciaMediaDias: null, proximaCompraEm: null })
    // As linhas carregadas são todas "momento"; os totais do filtro inteiro dizem outra coisa.
    const totais = [{ classeId: 'a', momento: 70, atrasado: 25 }, { classeId: 'b', momento: 5, atrasado: 0 }]
    mocks.listOpportunities
      .mockResolvedValueOnce({ items: [row('1', 'momento'), row('2', 'momento')], total: 100, nextOffset: 200, totais, classes: [] })
      .mockResolvedValueOnce({ items: [row('3', 'momento')], total: 100, nextOffset: null, totais, classes: [] })
    const model = await buildReportModel(companyCtx(['admin']), { relatorio: 'classificador_oportunidades' })
    expect(mocks.listOpportunities).toHaveBeenCalledTimes(2)
    expect(mocks.listOpportunities.mock.calls[1]![1]).toMatchObject({ offset: 200, limit: 200 })
    const kpis = model.secoes[0]!
    expect(kpis.tipo === 'indicadores' && kpis.itens.map((item) => [item.rotulo, item.valor])).toEqual([['Clientes', 100], ['No momento de recompra', 75], ['Atrasados', 25]])
    const table = model.secoes[1]!
    expect(table.tipo === 'tabela' && table.linhas).toHaveLength(3)
  })
})

describe('GET /api/{slug}/reports/{id}/download (comum aos formatos, ZC-89)', () => {
  it('quem gerou recebe a URL assinada; a busca filtra empresa e dono (registro antigo sem formato = PDF)', async () => {
    mocks.stored = { tipo: 'time', arquivo: { key: 'companies/a/reports/c/time.pdf', nome: 'time.pdf' } }
    const res = await download()
    expect(res.status).toBe(200)
    expect((await res.json()).data.url).toContain('companies/a/reports/c/time.pdf')
    expect(mocks.findOne).toHaveBeenCalledWith({ _id: REPORT_ID, companyId: IDS.companyA, userId: IDS.user })
    expect(mocks.getFileUrl).toHaveBeenCalledWith('companies/a/reports/c/time.pdf', { downloadName: 'time.pdf', expiresIn: 600 })
  })

  it('planilha XLSX baixa com o nome do arquivo', async () => {
    mocks.stored = { tipo: 'time', formato: 'xlsx', arquivo: { key: 'companies/a/reports/c/time-2026-11.xlsx', nome: 'time-2026-11.xlsx' } }
    expect((await download()).status).toBe(200)
    expect(mocks.getFileUrl).toHaveBeenCalledWith('companies/a/reports/c/time-2026-11.xlsx', { downloadName: 'time-2026-11.xlsx', expiresIn: 600 })
  })

  it('relatório de outra pessoa ou de outra empresa (não encontrado no filtro) → 404', async () => {
    mocks.stored = null
    expect((await download()).status).toBe(404)
    expect((await download('nao-e-id')).status).toBe(404)
  })

  it('quem perdeu a permissão da área → 403', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.stored = { tipo: 'time', arquivo: { key: 'k', nome: 'time.pdf' } }
    expect((await download()).status).toBe(403)
  })

  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await download()).status).toBe(404)
  })
})
