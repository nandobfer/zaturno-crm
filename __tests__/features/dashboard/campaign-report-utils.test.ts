import { describe, expect, it } from 'vitest'
import { aggregateReport, buildRanking, clampPeriod, endOfDayKey, sortRanking, startOfDayKey, type ReportRow } from '@/features/dashboard/utils/campaign-report-aggregate'
import { matchesFilters, sanitizeFilters } from '@/features/dashboard/utils/campaign-report-filters'

const day = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00-03:00`)

const row = (patch: Partial<ReportRow> = {}): ReportRow => ({
  vendedorId: 's1',
  contatado: false,
  contatoEm: null,
  motivo: 'fila',
  enviadoEm: null,
  lida: false,
  respondeuEm: null,
  leadId: null,
  etapa: null,
  convertido: false,
  convertidoEm: null,
  valor: 0,
  volumes: {},
  ...patch,
})

const vigencia = { de: '2026-10-01', ate: '2026-10-06' }
const sellers = new Map([['s1', 'Ana'], ['s2', 'Bruno']])
const range = (de: string, ate: string) => ({ inicio: startOfDayKey(de), fim: endOfDayKey(ate) })

describe('recorte de dias do relatório por campanha', () => {
  it('fica sempre dentro da vigência do disparo; um só dia vale como período de um dia', () => {
    expect(clampPeriod({}, vigencia)).toBeNull()
    expect(clampPeriod({ de: '2026-09-20', ate: '2026-10-30' }, vigencia)).toEqual(vigencia)
    expect(clampPeriod({ de: '2026-10-03' }, vigencia)).toEqual({ de: '2026-10-03', ate: '2026-10-03' })
    expect(clampPeriod({ de: '2026-11-01', ate: '2026-11-05' }, vigencia)).toEqual({ de: '2026-10-06', ate: '2026-10-06' })
  })

  it('contatos, conversões e volume contam só o período; público, motivos e etapas são a situação atual', () => {
    const rows = [
      row({ contatado: true, contatoEm: day('2026-10-01'), enviadoEm: day('2026-10-01'), motivo: null, leadId: 'l1', etapa: 'convertido', convertido: true, convertidoEm: day('2026-10-02'), valor: 1000, volumes: { pneus: 4 } }),
      row({ contatado: true, contatoEm: day('2026-10-05'), enviadoEm: day('2026-10-05'), motivo: null, leadId: 'l2', etapa: 'convertido', convertido: true, convertidoEm: day('2026-10-05'), valor: 500, volumes: { pneus: 2 } }),
      row({ motivo: 'sem_whatsapp' }),
    ]
    const all = aggregateReport(rows, { periodo: null, vigencia, sellers, prazoHoras: 24 })
    expect(all.kpis).toMatchObject({ clientes: 3, contatados: 2, naoContatados: 1, convertidos: 2, valor: 1500, volumes: { pneus: 6 } })

    const cut = aggregateReport(rows, { periodo: range('2026-10-05', '2026-10-06'), vigencia, sellers, prazoHoras: 24 })
    expect(cut.kpis).toMatchObject({ clientes: 3, contatados: 1, naoContatados: 1, convertidos: 1, valor: 500, volumes: { pneus: 2 } })
    expect(cut.etapas.find((item) => item.etapa === 'convertido')?.total).toBe(2)
    expect(cut.motivos.find((item) => item.motivo === 'sem_whatsapp')?.total).toBe(1)
    expect(cut.diario.map((item) => item.noPeriodo)).toEqual([false, false, false, false, true, true])
    expect(cut.diario.at(-1)?.acumulado).toBe(2)
  })

  it('"Aguardando entrega" e "Outros motivos" só aparecem quando há clientes', () => {
    const report = aggregateReport([row({ motivo: 'fila' })], { periodo: null, vigencia, sellers, prazoHoras: 24 })
    expect(report.motivos.map((item) => item.motivo)).not.toContain('aguardando_entrega')
    expect(report.motivos.map((item) => item.motivo)).not.toContain('outros')
  })
})

describe('ranking de vendedores', () => {
  const rows = [
    row({ vendedorId: 's1', leadId: 'a', convertido: true, convertidoEm: day('2026-10-02'), valor: 9000, volumes: { pneus: 2 } }),
    row({ vendedorId: 's2', leadId: 'b', convertido: true, convertidoEm: day('2026-10-02'), valor: 1000, volumes: { pneus: 20 } }),
    row({ vendedorId: 's2', leadId: 'c', convertido: true, convertidoEm: day('2026-10-03'), valor: 1000, volumes: { pneus: 1 } }),
    row({ vendedorId: '999999999999999999999999', leadId: 'd' }),
  ]

  it('ordena por quantidade de vendas, por volume de um indicador ou por valor', () => {
    const ranking = buildRanking(rows, { periodo: null, sellers, meId: 'x' })
    expect(sortRanking(ranking, 'vendas').map((entry) => entry.nome)).toEqual(['Bruno', 'Ana'])
    expect(sortRanking(ranking, 'valor').map((entry) => entry.nome)).toEqual(['Ana', 'Bruno'])
    expect(sortRanking(ranking, 'volume:pneus').map((entry) => [entry.nome, entry.volumes.pneus])).toEqual([['Bruno', 21], ['Ana', 2]])
  })

  it('o usuário aparece como "você" mesmo sem venda quando tem oportunidades', () => {
    const ranking = buildRanking(rows, { periodo: null, sellers, meId: '999999999999999999999999' })
    expect(ranking.find((entry) => entry.voce)).toMatchObject({ vendas: 0, oportunidades: 1 })
  })
})

describe('filtros regional → filial → vendedor', () => {
  const directory = {
    branches: new Map([
      ['f1', { nome: 'Londrina', cidade: 'Londrina', uf: 'PR', regionalId: 'r1' }],
      ['f2', { nome: 'Cambé', cidade: 'Cambé', uf: 'PR', regionalId: 'r1' }],
      ['f3', { nome: 'Sinop', cidade: 'Sinop', uf: 'MT', regionalId: 'r2' }],
    ]),
    regions: new Map([['r1', 'Paraná'], ['r2', 'Mato Grosso']]),
    sellers,
  }
  const rows = [
    { filialId: 'f1', regionalId: 'r1', vendedorId: 's1' },
    { filialId: 'f2', regionalId: 'r1', vendedorId: null },
    { filialId: 'f3', regionalId: 'r2', vendedorId: 's2' },
  ]

  it('encadeia as opções e descarta valores fora do escopo (ex.: editados na URL)', () => {
    const { filtros, opcoes } = sanitizeFilters({ regional: ['r1'], filial: ['f3', 'f2'], vendedor: ['s2', 'sem'] }, rows, directory, true)
    expect(opcoes.filiais.map((item) => item.id)).toEqual(['f2', 'f1'])
    expect(filtros).toEqual({ regional: ['r1'], filial: ['f2'], vendedor: ['sem'] })
    expect(rows.filter((item) => matchesFilters(item, filtros))).toEqual([rows[1]])
  })

  it('papel com carteira não tem filtro de vendedor', () => {
    const { filtros, opcoes } = sanitizeFilters({ regional: [], filial: [], vendedor: ['s1'] }, rows, directory, false)
    expect(opcoes.vendedorVisivel).toBe(false)
    expect(filtros.vendedor).toEqual([])
  })
})
