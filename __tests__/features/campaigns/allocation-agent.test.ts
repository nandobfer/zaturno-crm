import { describe, expect, it } from 'vitest'
import { DEFAULT_CAMPAIGN, campaignChangeSchema, campaignInputSchema, type CampaignInput } from '@/features/campaigns/schemas'
import { changedKeys, changeLines, changeOf, type ChangeNames } from '@/features/campaigns/utils/campaign-change'
import { allocationModeOptions } from '@/features/campaigns/utils/allocation-modes'

/** Alocação "Agente Atendente" (ZC-90): schema, opções do seletor e "O que mudou". */

const SELLER = 'b2b2b2b2b2b2b2b2b2b2b2b2'
const names: ChangeNames = { offers: new Map(), products: new Map(), users: new Map([[SELLER, 'Carla']]), goals: new Map() }
const alocacao = (over: Partial<CampaignInput['alocacao']>) => ({ ...DEFAULT_CAMPAIGN.alocacao, ...over })
const issuesOf = (value: unknown) => {
  const parsed = campaignInputSchema.shape.alocacao.safeParse(value)
  return parsed.success ? [] : parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message])
}

describe('schema da alocação', () => {
  it('agente é aceito sem vendedores e sem validar o tempo de reserva (ausente, nulo, fracionário, fora da faixa)', () => {
    expect(issuesOf(alocacao({ modo: 'agente', vendedores: [] }))).toEqual([])
    for (const reservaHoras of [500, null, 1.5, 'x', undefined]) expect(issuesOf({ modo: 'agente', vendedores: [], reservaHoras }), String(reservaHoras)).toEqual([])
    expect(issuesOf({ modo: 'agente', vendedores: [] })).toEqual([])
  })

  it('saída: no modo agente o tempo inválido vira null (o servidor mantém o gravado); nos outros, ausente vira 24', () => {
    const parse = (value: unknown) => campaignInputSchema.shape.alocacao.parse(value)
    expect(parse({ modo: 'agente', vendedores: [], reservaHoras: 1.5 }).reservaHoras).toBeNull()
    expect(parse({ modo: 'agente', vendedores: [], reservaHoras: 12 }).reservaHoras).toBe(12)
    expect(parse({ modo: 'filial', vendedores: [] }).reservaHoras).toBe(24)
  })

  it('regressão: manual sem vendedores e reserva fora de 1–72 continuam recusados', () => {
    expect(issuesOf(alocacao({ modo: 'manual', vendedores: [] }))).toEqual([['vendedores', 'Escolha ao menos um vendedor para o rateio manual']])
    expect(issuesOf(alocacao({ modo: 'filial', reservaHoras: 0 }))).toEqual([['reservaHoras', 'Informe entre 1 e 72 horas.']])
    expect(issuesOf(alocacao({ modo: 'manual', vendedores: [SELLER], reservaHoras: 73 }))).toEqual([['reservaHoras', 'Informe entre 1 e 72 horas.']])
    expect(issuesOf(alocacao({ modo: 'filial', reservaHoras: 24 }))).toEqual([])
    for (const reservaHoras of [null, 1.5, 'x']) expect(issuesOf({ modo: 'filial', vendedores: [], reservaHoras }), String(reservaHoras)).toEqual([['reservaHoras', 'Informe entre 1 e 72 horas.']])
  })

  it('modo desconhecido é recusado; a alteração aceita o modo agente', () => {
    expect(issuesOf(alocacao({ modo: 'outro' as never }))).not.toEqual([])
    expect(campaignChangeSchema.shape.alocacao.safeParse(alocacao({ modo: 'agente' })).success).toBe(true)
  })
})

describe('opções do seletor', () => {
  it('Agente Atendente aparece só com o agente disponível', () => {
    expect(allocationModeOptions(true, 'filial').map((option) => option.value)).toEqual(['filial', 'manual', 'agente'])
    expect(allocationModeOptions(false, 'filial').map((option) => option.value)).toEqual(['filial', 'manual'])
  })

  it('campanha gravada como agente com o agente indisponível: a opção fica visível e desabilitada', () => {
    expect(allocationModeOptions(false, 'agente').at(-1)).toEqual({ value: 'agente', label: 'Agente Atendente', disabled: true })
  })
})

describe('"O que mudou" da alteração', () => {
  const before = changeOf({ ...DEFAULT_CAMPAIGN, alocacao: alocacao({ modo: 'filial', reservaHoras: 24 }) })

  it('passar a Agente Atendente mostra o modo e a reserva que deixa de valer', () => {
    const after = changeOf({ ...DEFAULT_CAMPAIGN, alocacao: alocacao({ modo: 'agente', reservaHoras: 24 }) })
    expect(changeLines(before, after, names)).toEqual([
      { campo: 'Responsáveis pelas respostas', antes: 'Por filial (vendedor do cliente)', depois: 'Agente Atendente' },
      { campo: 'Tempo de reserva da conversa', antes: '24 h', depois: 'Não se aplica (Agente Atendente)' },
    ])
  })

  it('no modo agente o tempo de reserva guardado não conta como mudança', () => {
    const agente = changeOf({ ...DEFAULT_CAMPAIGN, alocacao: alocacao({ modo: 'agente', reservaHoras: 24 }) })
    const other = changeOf({ ...DEFAULT_CAMPAIGN, alocacao: alocacao({ modo: 'agente', reservaHoras: 48 }) })
    expect(changedKeys(agente, other)).toEqual([])
  })

  it('regressão: manual continua com os vendedores na linha', () => {
    const after = changeOf({ ...DEFAULT_CAMPAIGN, alocacao: alocacao({ modo: 'manual', vendedores: [SELLER], reservaHoras: 24 }) })
    expect(changeLines(before, after, names)).toEqual([{ campo: 'Responsáveis pelas respostas', antes: 'Por filial (vendedor do cliente)', depois: 'Manual: Carla' }])
  })
})
