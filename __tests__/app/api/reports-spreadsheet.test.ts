// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import * as XLSX from 'xlsx'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  team: vi.fn(),
  results: vi.fn(),
  uploadFile: vi.fn(),
  getFileUrl: vi.fn(async (key: string) => `https://s3.exemplo/${key}?assinada`),
  deleteFile: vi.fn(),
  created: [] as Array<Record<string, unknown>>,
  audit: vi.fn(),
  branches: [] as Array<{ _id: string; nome: string }>,
  listOpportunities: vi.fn(),
  campaignReport: vi.fn(),
  stored: null as Record<string, unknown> | null,
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('@/lib/storage/s3', () => ({ uploadFile: mocks.uploadFile, getFileUrl: mocks.getFileUrl, deleteFile: mocks.deleteFile, getFileBuffer: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/db/models/ReportFile', () => ({
  ReportFile: {
    create: async (doc: Record<string, unknown>) => {
      mocks.created.push(doc)
      return doc
    },
    findOne: () => ({ lean: async () => mocks.stored }),
  },
}))
vi.mock('@/features/dashboard/services/campaign-report', () => ({ campaignReport: mocks.campaignReport }))
const chain = (value: unknown) => ({ select: () => ({ lean: async () => value }) })
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain(mocks.branches) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/Region', () => ({ Region: { find: () => chain([]) } }))
vi.mock('@/features/users/services/company-members', () => ({ memberNames: async () => new Map() }))
vi.mock('@/features/classificador/services/opportunities-service', () => ({ listOpportunities: mocks.listOpportunities }))
vi.mock('@/features/dashboard/services/team', () => ({ team: mocks.team }))
vi.mock('@/features/dashboard/services/results', () => ({ results: mocks.results }))
vi.mock('@/features/funnel/services/funnel-board-service', async () => (await import('../../helpers/funnel-board')).funnelBoardServiceMock())

import { POST } from '@/app/api/[slug]/reports/spreadsheet/route'
import { GET as downloadRoute } from '@/app/api/[slug]/reports/[id]/download/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { REPORT_SPREADSHEET_AUDIT_ENTITY } from '@/features/reports/constants'
import { buildReportModel } from '@/features/reports/services/report-data'
import { companyCtx, IDS } from '../../helpers/auth'

/** POST /api/{slug}/reports/spreadsheet (ZC-89): planilha XLSX/CSV do relatório, guardada, registrada e auditada. */

const params = { params: Promise.resolve({ slug: 'acme' }) }
const post = (body: unknown) => new NextRequest('http://x/api/acme/reports/spreadsheet', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

const teamDto = {
  cards: { aguardando: { total: 5, itens: [] }, sla_estourado: { total: 2, itens: [] }, sem_responsavel: { total: 0, itens: [] }, abandonadas: { total: 0, itens: [] }, paradas: { total: 1, itens: [] } },
  vendedores: [
    { id: 'a', nome: 'Ana', filiais: ['Centro'], conversas: 4, aguardando: 2, slaEstourado: 1, leadsAtivos: 3, emCotacao: 1 },
    { id: 'b', nome: 'Bruno', filiais: ['Centro'], conversas: 6, aguardando: 1, slaEstourado: 0, leadsAtivos: 5, emCotacao: 2 },
  ],
  leadsSemResponsavel: [],
}

const uploaded = () => {
  const [key, buffer, type] = mocks.uploadFile.mock.calls[0]!
  return { key: key as string, buffer: buffer as Buffer, type: type as string }
}

const REPORT_ID = 'cccccccccccccccccccccccc'
const download = () => downloadRoute(new NextRequest(`http://x/api/acme/reports/${REPORT_ID}/download?download=1`), { params: Promise.resolve({ slug: 'acme', id: REPORT_ID }) })

/** Mesmo perfil, sem `dashboard.ranking` (a revogação só dessa permissão). */
const withoutRanking = () => {
  const ctx = companyCtx(['gerente'])
  return { ...ctx, can: (permission: string) => permission !== 'dashboard.ranking' && ctx.can(permission as never) }
}

const campaignDto = (overrides: Record<string, unknown> = {}) => ({
  campanhas: [],
  campanha: { id: 'c1', codigo: 'C-1', nome: 'Verão' },
  vigencia: { de: '2026-11-01', ate: '2026-11-30' },
  periodo: null,
  indicadoresVolume: [{ id: 'v1', nome: 'Óleo', unidade: 'L' }],
  relatorio: {
    kpis: { clientes: 10, contatados: 8, naoContatados: 2, convertidos: 3, valor: 4500.75, volumes: { v1: 1.25 } },
    conversao: { comContato: 3, semContato: 0 },
    etapas: [],
    responsaveis: [],
    motivos: [],
    entrega: { publico: 10, enviadas: 10, entregues: 9, lidas: 8, responderam: 5 },
    diario: [],
  },
  ranking: { podeAlternar: false, filiais: null, empresa: [{ vendedorId: 'a', nome: 'Ana', vendas: 2, valor: 3000.5, volumes: {}, oportunidades: 4, voce: false }] },
  metas: [
    { nome: 'Faturamento', tipoValor: 'moeda', valor: 5000, realizado: 1234.56, progresso: 0.2469, status: 'em_andamento' },
    { nome: 'Conversão', tipoValor: 'percentual', valor: 30, realizado: 12.5, progresso: 0.4167, status: null },
  ],
  agente: null,
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.created = []
  mocks.stored = null
  mocks.campaignReport.mockResolvedValue(campaignDto())
  mocks.branches = [{ _id: IDS.branch1, nome: 'Centro' }]
  mocks.team.mockResolvedValue(teamDto)
  mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
})

describe('POST /api/{slug}/reports/spreadsheet', () => {
  it('XLSX (padrão): guarda na pasta da empresa, registra com o formato, audita sem dados e devolve abas, filtros e arquivo', async () => {
    const res = await POST(post({ relatorio: 'time', periodo: 'personalizado', de: '2026-10-01', ate: '2026-10-31', filial: [IDS.branch1] }), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.relatorio).toMatchObject({ tipo: 'time', titulo: 'Desempenho do time', formato: 'xlsx', filtros: [{ rotulo: 'Filiais', valor: 'Centro' }] })
    expect(data.relatorio.periodo).toBe('01/10/2026 a 31/10/2026')
    expect(data.relatorio.abas.length).toBeGreaterThan(0)
    expect(data.arquivo).toMatchObject({ nome: 'desempenho-do-time-2026-10.xlsx', formato: 'xlsx', paginas: null, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    expect(data.arquivo.url).toContain('assinada')

    const { key, buffer, type } = uploaded()
    expect(key).toMatch(new RegExp(`^companies/${IDS.companyA}/reports/[a-f0-9]{24}/desempenho-do-time-2026-10\\.xlsx$`))
    expect(type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    expect(buffer.subarray(0, 2).toString('latin1')).toBe('PK')
    expect(XLSX.read(buffer, { type: 'buffer' }).SheetNames.at(-1)).toBe('Sobre o relatório')

    expect(mocks.created[0]).toMatchObject({ companyId: IDS.companyA, userId: IDS.user, tipo: 'time', formato: 'xlsx', origem: 'interface', arquivo: { nome: 'desempenho-do-time-2026-10.xlsx', paginas: null } })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: REPORT_SPREADSHEET_AUDIT_ENTITY, acao: 'CRIAR' }))
    expect(JSON.stringify(mocks.audit.mock.calls[0]![0])).not.toContain('Bruno')
  }, 30_000)

  it('mesmo filtro, mesmo número: as células da planilha são as do modelo do relatório (serviço da tela)', async () => {
    await POST(post({ relatorio: 'time', periodo: '7d' }), params)
    const model = await buildReportModel(companyCtx(['gerente']), { relatorio: 'time', periodo: '7d' })
    const book = XLSX.read(uploaded().buffer, { type: 'buffer' })
    for (const section of model.secoes) {
      if (section.tipo !== 'tabela' || !section.linhas.length) continue
      const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[section.titulo]!, { header: 1, raw: true })
      expect(rows[0]).toEqual(section.colunas.map((column) => column.rotulo))
      section.linhas.forEach((line, r) => line.forEach((value, c) => typeof value === 'number' && column(section, c) !== 'percentual' && expect(rows[r + 1]![c]).toBe(value)))
    }
    expect(mocks.team.mock.calls[0]![1]).toEqual(mocks.team.mock.calls[1]![1])
  }, 30_000)

  it('CSV do personalizado: BOM, ";" e o nome com o período informado', async () => {
    const res = await POST(post({ relatorio: 'personalizado', formato: 'csv', titulo: 'Clientes em risco', de: '2026-11-01', ate: '2026-11-30', secoes: [{ tipo: 'tabela', titulo: 'Clientes', colunas: [{ rotulo: 'Cliente', formato: 'texto' }, { rotulo: 'Total comprado', formato: 'moeda' }], linhas: [['Padaria São João', 1500.5]] }] }), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.arquivo).toMatchObject({ nome: 'clientes-em-risco-2026-11.csv', formato: 'csv' })
    expect(data.relatorio.abas).toEqual([{ nome: 'Clientes', linhas: 1, colunas: 2 }])
    const { buffer, type } = uploaded()
    expect(type).toBe('text/csv; charset=utf-8')
    expect(buffer.toString('utf8')).toBe('\uFEFFCliente;Total comprado (R$)\r\nPadaria São João;1500,50\r\n')
    expect(mocks.created[0]).toMatchObject({ formato: 'csv', arquivo: { linhas: 1 } })
  }, 30_000)

  it('F1: planilha com o ranking exige dashboard.ranking também no download; revogar só ela → 403', async () => {
    const res = await POST(post({ relatorio: 'relatorio_campanha', campanhaId: 'aaaaaaaaaaaaaaaaaaaaaaa1' }), params)
    expect(res.status).toBe(200)
    expect((await res.json()).data.relatorio.abas.map((sheet: { nome: string }) => sheet.nome)).toContain('Ranking de vendedores')
    expect(mocks.created[0]).toMatchObject({ permissoes: ['dashboard.ranking'] })
    mocks.stored = { tipo: 'relatorio_campanha', permissoes: mocks.created[0]!.permissoes, arquivo: { key: 'k', nome: 'a.xlsx' } }
    expect((await download()).status).toBe(200)
    mocks.requireCompany.mockResolvedValue(withoutRanking())
    const denied = await download()
    expect(denied.status).toBe(403)
    expect((await denied.json()).error).toBe('Seu perfil não permite mais baixar esse relatório.')
  }, 30_000)

  it('F7: CSV do ranking exige dashboard.ranking; CSV de outra tabela não (e baixa depois da revogação)', async () => {
    await POST(post({ relatorio: 'relatorio_campanha', formato: 'csv', secao: 4 }), params)
    expect((mocks.created[0]!.arquivo as { nome: string }).nome).toMatch(/\.csv$/)
    expect(mocks.created[0]).toMatchObject({ permissoes: ['dashboard.ranking'] })
    expect(uploaded().buffer.toString('utf8')).toContain('Ana;2;4;3000,50')
    mocks.stored = { tipo: 'relatorio_campanha', permissoes: mocks.created[0]!.permissoes, arquivo: { key: 'k', nome: 'a.csv' } }
    mocks.requireCompany.mockResolvedValue(withoutRanking())
    expect((await download()).status).toBe(403)

    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    mocks.created = []
    await POST(post({ relatorio: 'relatorio_campanha', formato: 'csv', secao: 1 }), params)
    expect(mocks.created[0]).toMatchObject({ permissoes: [] })
    mocks.stored = { tipo: 'relatorio_campanha', permissoes: mocks.created[0]!.permissoes, arquivo: { key: 'k', nome: 'b.csv' } }
    mocks.requireCompany.mockResolvedValue(withoutRanking())
    expect((await download()).status).toBe(200)
  }, 30_000)

  it('F8: CSV de metas mistas leva a unidade de cada linha em "Tipo de valor"', async () => {
    await POST(post({ relatorio: 'relatorio_campanha', formato: 'csv', secao: 5 }), params)
    const lines = uploaded().buffer.toString('utf8').slice(1).split('\r\n')
    expect(lines[0]).toBe('Meta;Valor;Realizado;Atingido;Situação;Tipo de valor')
    expect(lines[1]).toMatch(/^Faturamento;5000,00;1234,56;24,7%;.*;Reais \(R\$\)$/)
    expect(lines[2]).toMatch(/^Conversão;30%;12,5%;41,7%;;Percentual \(%\)$/)
  }, 30_000)

  it('F5: quantidade 1,005 aparece 1.01 na célula relida do XLSX, como o painel (1,01)', async () => {
    const dto = campaignDto()
    mocks.campaignReport.mockResolvedValue({ ...dto, relatorio: { ...dto.relatorio, kpis: { ...dto.relatorio.kpis, volumes: { v1: 1.005 } } } })
    await POST(post({ relatorio: 'relatorio_campanha' }), params)
    const sheet = XLSX.read(uploaded().buffer, { type: 'buffer', cellNF: true }).Sheets['Indicadores da campanha']!
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false })
    expect(rows).toContainEqual(['Óleo (L)', '1.01'])
    expect((1.005).toLocaleString('pt-BR', { maximumFractionDigits: 2 })).toBe('1,01')
  }, 30_000)

  it('F12: personalizado com quantidades pequenas guarda os valores originais e a soma das células bate com o Total', async () => {
    const linhas = Array.from({ length: 250 }, (_, i) => [`Item ${i}`, 0.004])
    const res = await POST(post({ relatorio: 'personalizado', titulo: 'Volumes', secoes: [{ tipo: 'tabela', titulo: 'Volumes', colunas: [{ rotulo: 'Item', formato: 'texto' }, { rotulo: 'Litros', formato: 'quantidade', totalizar: true }], linhas }] }), params)
    expect(res.status).toBe(200)
    const rows = XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(uploaded().buffer, { type: 'buffer' }).Sheets.Volumes!, { header: 1, raw: true })
    const cells = rows.slice(1, 251).map((row) => row[1] as number)
    expect(cells.every((value) => value === 0.004)).toBe(true)
    const total = rows[251]!
    expect(total[0]).toBe('Total')
    expect(total[1] as number).toBeCloseTo(cells.reduce((sum, value) => sum + value, 0), 10)
    expect(total[1] as number).toBeCloseTo(1, 10)
  }, 30_000)

  it('F10: filtro só com "Meta" não ganha a coluna "Tipo de valor"', async () => {
    await POST(post({ relatorio: 'relatorio_campanha', formato: 'csv', colunas: ['Meta'] }), params)
    expect(uploaded().buffer.toString('utf8').slice(1)).toBe('Meta\r\nFaturamento\r\nConversão\r\n')
  }, 30_000)

  it('F11: ranking com só algumas colunas ainda exige dashboard.ranking no download', async () => {
    await POST(post({ relatorio: 'relatorio_campanha', formato: 'csv', colunas: ['Vendedor', 'Vendas'] }), params)
    expect(uploaded().buffer.toString('utf8').slice(1)).toBe('Vendedor;Vendas\r\nAna;2\r\n')
    expect(mocks.created[0]).toMatchObject({ permissoes: ['dashboard.ranking'] })
    mocks.stored = { tipo: 'relatorio_campanha', permissoes: mocks.created[0]!.permissoes, arquivo: { key: 'k', nome: 'a.csv' } }
    expect((await download()).status).toBe(200)
    mocks.requireCompany.mockResolvedValue(withoutRanking())
    expect((await download()).status).toBe(403)
  }, 30_000)

  it('F9: datas invertidas no personalizado viram o mesmo intervalo na ordem certa (nome, resposta, registro e Sobre)', async () => {
    const res = await POST(post({ relatorio: 'personalizado', titulo: 'Clientes', de: '2026-11-30', ate: '2026-11-01', secoes: [{ tipo: 'tabela', titulo: 'Clientes', colunas: [{ rotulo: 'Cliente', formato: 'texto' }], linhas: [['A']] }] }), params)
    const { data } = await res.json()
    expect(data.arquivo.nome).toBe('clientes-2026-11.xlsx')
    expect(data.relatorio.periodo).toBe('01/11/2026 a 30/11/2026')
    expect(mocks.created[0]).toMatchObject({ periodo: '01/11/2026 a 30/11/2026' })
    const sobre = XLSX.utils.sheet_to_json<string[]>(XLSX.read(uploaded().buffer, { type: 'buffer' }).Sheets['Sobre o relatório']!, { header: 1 })
    expect(sobre).toContainEqual(['Período', '01/11/2026 a 30/11/2026'])
  }, 30_000)

  it('F1: sem ranking no relatório, nenhuma permissão extra é exigida', async () => {
    mocks.campaignReport.mockResolvedValue(campaignDto({ ranking: null }))
    await POST(post({ relatorio: 'relatorio_campanha' }), params)
    expect(mocks.created[0]).toMatchObject({ permissoes: [] })
  }, 30_000)

  it('F4/F5: metas da campanha como números com centavos e quantidade fracionada visível', async () => {
    await POST(post({ relatorio: 'relatorio_campanha' }), params)
    const book = XLSX.read(uploaded().buffer, { type: 'buffer', cellNF: true })
    const metas = book.Sheets['Metas da campanha']!
    expect(metas.B2).toMatchObject({ t: 'n', v: 5000, z: '"R$" #,##0.00' })
    expect(metas.C2).toMatchObject({ t: 'n', v: 1234.56 })
    expect(XLSX.SSF.format(metas.C2!.z as string, 1234.56)).toBe('R$ 1,234.56')
    expect(metas.C3).toMatchObject({ t: 'n', v: 0.125, z: '0.0%' })
    const kpis = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets['Indicadores da campanha']!, { header: 1, raw: true })
    expect(kpis).toContainEqual(['Óleo (L)', 1.25])
    const oleo = Object.values(book.Sheets['Indicadores da campanha']!).find((cell) => (cell as XLSX.CellObject).v === 1.25) as XLSX.CellObject
    expect(XLSX.SSF.format(oleo.z as string, 1.25)).toBe('1.25')
  }, 30_000)

  it('F6: personalizado com de/ate e sem descrição: o período sai das datas na resposta, no registro e na aba Sobre', async () => {
    const res = await POST(post({ relatorio: 'personalizado', titulo: 'Clientes', de: '2026-11-01', ate: '2026-11-30', secoes: [{ tipo: 'tabela', titulo: 'Clientes', colunas: [{ rotulo: 'Cliente', formato: 'texto' }], linhas: [['A']] }] }), params)
    const { data } = await res.json()
    expect(data.relatorio.periodo).toBe('01/11/2026 a 30/11/2026')
    expect(data.arquivo.nome).toBe('clientes-2026-11.xlsx')
    expect(mocks.created[0]).toMatchObject({ periodo: '01/11/2026 a 30/11/2026' })
    const sobre = XLSX.utils.sheet_to_json<string[]>(XLSX.read(uploaded().buffer, { type: 'buffer' }).Sheets['Sobre o relatório']!, { header: 1 })
    expect(sobre).toContainEqual(['Período', '01/11/2026 a 30/11/2026'])
  }, 30_000)

  it('F3: texto em coluna numérica é recusado com a célula identificada (sem total errado)', async () => {
    const res = await POST(post({ relatorio: 'personalizado', titulo: 'Vendas', secoes: [{ tipo: 'tabela', titulo: 'Vendas', colunas: [{ rotulo: 'Cliente', formato: 'texto' }, { rotulo: 'Valor', formato: 'moeda', totalizar: true }], linhas: [['A', '1500,50'], ['B', 200]] }] }), params)
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('Tabela \\"Vendas\\", linha 1, coluna \\"Valor\\": use número')
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('CSV com seção inexistente → 400 claro, sem arquivo', async () => {
    const res = await POST(post({ relatorio: 'personalizado', formato: 'csv', secao: 3, titulo: 'Clientes', secoes: [{ tipo: 'tabela', titulo: 'Clientes', colunas: [{ rotulo: 'Cliente', formato: 'texto' }], linhas: [['A']] }] }), params)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('O relatório tem 1 tabela; escolha a seção de 1 a 1.')
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('oportunidades do Classificador: lê até 5.000 linhas (o PDF lê 2.000) e avisa o corte', async () => {
    const row = (id: number) => ({ id: String(id), razaoSocial: `Cliente ${id}`, classe: null, nota: 50, recompra: 'momento', vendedorNome: null, filialNome: null, ultimaCompraEm: null, frequenciaMediaDias: null, proximaCompraEm: null })
    let offset = 0
    mocks.listOpportunities.mockImplementation(async (_ctx: unknown, query: { offset: number; limit: number }) => {
      offset = query.offset
      return { items: Array.from({ length: query.limit }, (_, i) => row(offset + i)), total: 7000, nextOffset: offset + query.limit, totais: [{ classeId: 'a', momento: 7000, atrasado: 0 }], classes: [] }
    })
    const res = await POST(post({ relatorio: 'classificador_oportunidades' }), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.relatorio.abas).toContainEqual({ nome: 'Clientes', linhas: 5000, colunas: 7 })
    expect(data.relatorio.avisos).toContain('Clientes: Mostrando 5.000 de 7.000 clientes.')
  }, 30_000)

  it('sem a permissão da área do relatório → 403 com mensagem clara, sem consultar nem guardar', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await POST(post({ relatorio: 'time' }), params)
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('Seu perfil não permite gerar esse relatório.')
    expect(mocks.team).not.toHaveBeenCalled()
    expect(mocks.uploadFile).not.toHaveBeenCalled()
  })

  it('slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await POST(post({ relatorio: 'time' }), params)).status).toBe(404)
  })

  it('entrada inválida → 400', async () => {
    expect((await POST(post({ relatorio: 'time', formato: 'ods' }), params)).status).toBe(400)
    expect((await POST(post({ relatorio: 'personalizado', titulo: 'Sem seções', secoes: [] }), params)).status).toBe(400)
  })

  it('falha ao guardar no storage → 503, sem registro nem auditoria', async () => {
    mocks.uploadFile.mockRejectedValueOnce(new Error('S3 fora'))
    const res = await POST(post({ relatorio: 'time' }), params)
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe('REPORT_STORAGE_UNAVAILABLE')
    expect(mocks.created).toHaveLength(0)
    expect(mocks.audit).not.toHaveBeenCalled()
  }, 30_000)
})

function column(section: { colunas: Array<{ formato: string }> }, index: number) {
  return section.colunas[index]!.formato
}
