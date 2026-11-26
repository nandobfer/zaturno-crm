import { describe, expect, it } from 'vitest'
import { buildCampaignReport, buildMyDay, buildResults, buildTeam } from '@/features/reports/builders/dashboard'
import { buildOpportunities } from '@/features/reports/builders/classificador'
import { buildCustom } from '@/features/reports/builders/custom'
import { reportPdfRequestSchema } from '@/features/reports/schemas'
import { REPORT_LIMITS } from '@/features/reports/constants'
import type { CampaignReportDto, MyDayDto, ResultsDto, TeamDto } from '@/features/dashboard/types'
import type { ReportSection } from '@/features/reports/types'
import type { OpportunityDto } from '@/features/classificador/types'

/** Construtores dos tipos prontos: os números do PDF são os do DTO do serviço (sem recálculo). */

const table = (secoes: ReportSection[], titulo: string) => {
  const found = secoes.find((s) => s.tipo === 'tabela' && s.titulo === titulo)
  if (!found || found.tipo !== 'tabela') throw new Error(`Tabela ${titulo} ausente`)
  return found
}
const ind = (valor: number, anterior: number | null = null) => ({ valor, anterior, tendencia: 'sem_base' as const })

describe('Meu dia', () => {
  it('filas com os números do DTO e próximas ações com o motivo da tela', () => {
    const dto = {
      filas: { sla_estourado: 1, sem_responsavel_aguardando: 0, janela_expirando: 2, aguardando_resposta: 3, janela_fechada_cotacao: 0, abandonada: 0, parada: 4 },
      criticas: [],
      proximasAcoes: [{ conversationId: 'c', nome: 'Maria', motivo: 'janela_expirando', ultimaMensagemEm: '2026-11-20T12:00:00Z' }],
      leadsQuentes: [],
      recemAtribuidos: [],
    } as unknown as MyDayDto
    const built = buildMyDay(dto)
    const filas = built.secoes[0]!
    expect(filas.tipo === 'indicadores' && filas.itens.find((i) => i.rotulo === 'Paradas')?.valor).toBe(4)
    expect(table(built.secoes, 'Próximas ações').linhas[0]).toEqual(['Maria', 'Janela expirando', '2026-11-20T12:00:00Z'])
    expect(built.resumo).toContain('10 conversas')
  })
})

describe('Time', () => {
  it('total da tabela de vendedores igual à soma do DTO', () => {
    const dto = {
      cards: { aguardando: { total: 5, itens: [] }, sla_estourado: { total: 2, itens: [] }, sem_responsavel: { total: 0, itens: [] }, abandonadas: { total: 0, itens: [] }, paradas: { total: 1, itens: [] } },
      vendedores: [
        { id: 'a', nome: 'Ana', filiais: ['Centro'], conversas: 4, aguardando: 2, slaEstourado: 1, leadsAtivos: 3, emCotacao: 1 },
        { id: 'b', nome: 'Bruno', filiais: ['Zona 7', 'Centro'], conversas: 6, aguardando: 3, slaEstourado: 1, leadsAtivos: 2, emCotacao: 0 },
      ],
      leadsSemResponsavel: [],
    } as TeamDto
    const vendedores = table(buildTeam(dto).secoes, 'Vendedores')
    expect(vendedores.total).toEqual(['Total', null, 10, 5, 2, 5, 1])
    expect(vendedores.linhas[1]![1]).toBe('Zona 7, Centro')
  })
})

describe('Resultados', () => {
  it('convertido por filial e indicadores iguais ao DTO; sem dado continua sem dado', () => {
    const dto = {
      convertido: ind(1500, 1000),
      cotacaoAceitaCampanha: ind(500),
      funil: { prospeccao: 1, lead: 2, venda_quente: 3, convertido: 4, perdido: 0, opt_out: 0 },
      porFilial: [
        { filialId: '1', nome: 'Centro', regional: 'Sul', convertido: 1000 },
        { filialId: '2', nome: 'Zona 7', regional: null, convertido: null },
        { filialId: '3', nome: 'Norte', regional: 'Norte', convertido: 500 },
      ],
      porRegional: null,
      mensal: null,
      metasCampanhas: null,
    } as ResultsDto
    const built = buildResults(dto)
    const kpis = built.secoes[0]!
    expect(kpis.tipo === 'indicadores' && kpis.itens[0]).toMatchObject({ valor: 1500, anterior: 1000, formato: 'moeda' })
    const filiais = table(built.secoes, 'Convertido por filial')
    expect(filiais.total).toEqual(['Total', null, 1500])
    expect(filiais.linhas[1]![2]).toBeNull()
    expect(table(built.secoes, 'Funil por etapa').total).toEqual(['Total', 10])
  })
})

describe('Relatório da campanha', () => {
  const dto = (ranking: CampaignReportDto['ranking']) =>
    ({
      campanha: { id: 'c', codigo: 'C-12', nome: 'Black Friday' },
      relatorio: {
        kpis: { clientes: 100, contatados: 80, naoContatados: 20, convertidos: 10, valor: 7000, volumes: {} },
        entrega: { publico: 100, enviadas: 95, entregues: 80, lidas: 60, responderam: 30 },
        etapas: [{ etapa: 'convertido', total: 10 }],
        responsaveis: [{ nome: 'Ana', total: 60 }, { nome: 'Bruno', total: 40 }],
        motivos: [],
      },
      indicadoresVolume: [],
      ranking,
      metas: [],
      agente: null,
    }) as unknown as CampaignReportDto

  it('ranking só entra quando o DTO traz (sem dashboard.ranking o serviço devolve nulo)', () => {
    const withRanking = buildCampaignReport(dto({ empresa: [{ nome: 'Ana', vendas: 6, oportunidades: 50, valor: 4000 }, { nome: 'Bruno', vendas: 4, oportunidades: 30, valor: 3000 }] } as unknown as CampaignReportDto['ranking']))
    expect(table(withRanking.secoes, 'Ranking de vendedores').total).toEqual(['Total', 10, 80, 7000])
    const without = buildCampaignReport(dto(null))
    expect(without.secoes.some((s) => s.tipo === 'tabela' && s.titulo === 'Ranking de vendedores')).toBe(false)
    expect(without.titulo).toBe('Relatório da campanha C-12 · Black Friday')
  })

  it('total por responsável bate com os clientes da campanha', () => {
    expect(table(buildCampaignReport(dto(null)).secoes, 'Por responsável').total).toEqual(['Total', 100])
  })
})

describe('Oportunidades do Classificador', () => {
  it('indicadores vêm dos totais do serviço (filtro inteiro), mesmo com a lista cortada pelo limite', () => {
    const item = { id: '1', razaoSocial: 'Acme', classe: null, nota: 80, recompra: 'atrasado', vendedorNome: null, filialNome: null, ultimaCompraEm: null, frequenciaMediaDias: null, proximaCompraEm: null } as OpportunityDto
    const totais = [{ classeId: 'a', momento: 1000, atrasado: 431 }, { classeId: 'b', momento: 600, atrasado: 400 }]
    const built = buildOpportunities([item], 2431, totais)
    expect(table(built.secoes, 'Clientes').observacao).toBe('Mostrando 1 de 2.431 clientes.')
    const kpis = built.secoes[0]!
    expect(kpis.tipo === 'indicadores' && kpis.itens.map((i) => [i.rotulo, i.valor])).toEqual([['Clientes', 2431], ['No momento de recompra', 1600], ['Atrasados', 831]])
  })
})

describe('Personalizado', () => {
  it('o total é recalculado (nunca vem do modelo)', () => {
    const built = buildCustom([
      { tipo: 'tabela', titulo: 'Vendas', colunas: [{ rotulo: 'Vendedor', formato: 'texto' }, { rotulo: 'Valor', formato: 'moeda', totalizar: true }], linhas: [['Ana', 100], ['Bruno', 250.5]] },
    ])
    expect(table(built.secoes, 'Vendas').total).toEqual(['Total', 350.5])
  })

  it('recusa linhas com número de células diferente das colunas e acima dos limites', () => {
    const base = { relatorio: 'personalizado', titulo: 'Vendas de outubro' }
    const mismatch = reportPdfRequestSchema.safeParse({ ...base, secoes: [{ tipo: 'tabela', titulo: 'T', colunas: [{ rotulo: 'A', formato: 'texto' }], linhas: [['a', 1]] }] })
    expect(mismatch.success).toBe(false)
    const tooMany = reportPdfRequestSchema.safeParse({ ...base, secoes: Array.from({ length: REPORT_LIMITS.secoes + 1 }, () => ({ tipo: 'texto', texto: 'x' })) })
    expect(tooMany.success).toBe(false)
    const totalText = reportPdfRequestSchema.safeParse({ ...base, secoes: [{ tipo: 'tabela', titulo: 'T', colunas: [{ rotulo: 'A', formato: 'texto', totalizar: true }], linhas: [] }] })
    expect(totalText.success).toBe(false)
    expect(reportPdfRequestSchema.safeParse({ ...base, secoes: [{ tipo: 'texto', texto: 'ok' }] }).success).toBe(true)
  })
})
