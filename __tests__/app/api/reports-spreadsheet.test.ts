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
  },
}))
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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.created = []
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
