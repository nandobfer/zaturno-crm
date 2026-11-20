import { describe, expect, it } from 'vitest'
import {
  acceptedWithinValidity,
  agentConversions,
  agentEvolution,
  agentFunnel,
  agentTotals,
  attributeQuote,
  buildSalesAgentDashboard,
  isAgentQuote,
  type AgentQuoteRow,
  type AgentSessionRow,
} from '@/features/dashboard/utils/sales-agent-aggregate'

const at = (iso: string) => new Date(`${iso}-03:00`)

const session = (patch: Partial<AgentSessionRow> = {}): AgentSessionRow => ({
  id: 's1',
  status: 'passado',
  quoteId: null,
  leadId: 'l1',
  filialId: 'f1',
  campanhaId: null,
  motivo: 'pedido_cotacao',
  destino: 'vendedor',
  segmento: 'recorrente',
  grupo: 'jogadas',
  jogadas: [],
  iniciadoEm: at('2026-09-20T10:00:00'),
  encerradoEm: at('2026-09-20T10:30:00'),
  ...patch,
})

const quote = (patch: Partial<AgentQuoteRow> = {}): AgentQuoteRow => ({
  id: 'q1',
  leadId: 'l1',
  total: 4800,
  origem: 'agente',
  aceitaEm: at('2026-10-05T15:00:00'),
  createdAt: at('2026-09-20T10:20:00'),
  envios: [],
  ...patch,
})

describe('cotação do agente', () => {
  it('montada pelo agente ou com envio feito por ele; a do vendedor não conta', () => {
    expect(isAgentQuote(quote())).toBe(true)
    expect(isAgentQuote(quote({ origem: null, envios: [{ em: at('2026-09-21T09:00:00'), userId: null, validaAte: null }] }))).toBe(true)
    expect(isAgentQuote(quote({ origem: null, envios: [{ em: at('2026-09-21T09:00:00'), userId: 'u1', validaAte: null }] }))).toBe(false)
    expect(isAgentQuote(quote({ origem: null }))).toBe(false)
  })

  it('validade do ÚLTIMO envio; envio sem prazo ou cotação nunca enviada conta sempre', () => {
    const late = quote({ envios: [{ em: at('2026-09-21T09:00:00'), userId: null, validaAte: at('2026-09-28T23:59:59') }] })
    expect(acceptedWithinValidity(late)).toBe(false)
    const renewed = quote({ envios: [...late.envios, { em: at('2026-10-01T09:00:00'), userId: 'u1', validaAte: at('2026-10-10T23:59:59') }] })
    expect(acceptedWithinValidity(renewed)).toBe(true)
    expect(acceptedWithinValidity(quote({ envios: [{ em: at('2026-09-21T09:00:00'), userId: null, validaAte: null }] }))).toBe(true)
    expect(acceptedWithinValidity(quote())).toBe(true)
    expect(acceptedWithinValidity(quote({ aceitaEm: null }))).toBe(false)
  })

  it('atribuída ao atendimento que guardou a cotação ou ao último do lead antes dela', () => {
    const older = session({ id: 'old', iniciadoEm: at('2026-09-01T10:00:00') })
    const recent = session({ id: 'recent', iniciadoEm: at('2026-09-20T10:00:00') })
    const after = session({ id: 'after', iniciadoEm: at('2026-09-25T10:00:00') })
    expect(attributeQuote(quote(), [older, recent, after])?.id).toBe('recent')
    expect(attributeQuote(quote(), [older, session({ id: 'own', quoteId: 'q1', iniciadoEm: at('2026-08-01T10:00:00') })])?.id).toBe('own')
    expect(attributeQuote(quote({ leadId: 'outro' }), [recent])).toBeNull()
  })

  it('montada em setembro, ajustada pelo vendedor e aceita em outubro: conta pelo valor aceito; a do vendedor não', () => {
    const conversions = agentConversions(
      [quote({ total: 5200 }), quote({ id: 'q2', origem: null, envios: [{ em: at('2026-10-02T09:00:00'), userId: 'u1', validaAte: null }] })],
      [session({ quoteId: 'q1' })],
    )
    expect(conversions.map((item) => [item.quoteId, item.total, item.aceitaEm.toISOString()])).toEqual([['q1', 5200, at('2026-10-05T15:00:00').toISOString()]])
  })
})

describe('totais e funil', () => {
  const sessions = [
    session({ id: 'a', quoteId: 'q1' }),
    session({ id: 'b', quoteId: 'q2', status: 'encerrado', destino: null, motivo: null }),
    session({ id: 'c', status: 'passado', quoteId: null, motivo: 'produto_nao_encontrado', destino: 'bolsao' }),
    session({ id: 'd', status: 'ativo', destino: null, motivo: null, encerradoEm: null }),
  ]
  const conversions = [{ quoteId: 'q1', total: 1000, aceitaEm: at('2026-09-22T10:00:00'), session: sessions[0]! }]

  it('% com cotação = atendimentos com cotação do agente ÷ atendimentos; conversão = aceitas ÷ atendimentos', () => {
    expect(agentTotals(sessions, conversions)).toMatchObject({ atendimentos: 4, passagens: 2, comCotacao: 2, convertidos: 1, valorConvertido: 1000, taxaCotacao: 50, taxaConversao: 25, duracaoMediaMin: 30 })
  })

  it('funil Atendimentos → Com cotação → Convertidos, sem a passagem como etapa', () => {
    expect(agentFunnel(agentTotals(sessions, conversions)).map((step) => [step.id, step.valor, step.pctAnterior])).toEqual([
      ['atendimentos', 4, null],
      ['cotacao', 2, 50],
      ['convertidos', 1, 50],
    ])
  })

  it('agente que converte sem passar e passagens sem cotação: funil monotônico e passagens ao lado (issue #128)', () => {
    const dto = buildSalesAgentDashboard({
      sessions: [session({ id: 'a', status: 'encerrado', quoteId: 'q1', motivo: null, destino: null }), session({ id: 'b' }), session({ id: 'c', destino: 'bolsao' })],
      conversions: [{ quoteId: 'q1', total: 12363, aceitaEm: at('2026-10-20T12:00:00'), session: session({ id: 'a', quoteId: 'q1' }) }],
      previous: null,
      inicio: at('2026-09-28T00:00:00'),
      fim: at('2026-10-27T23:00:00'),
      branchName: () => 'Filial',
    })
    expect(dto.funil.etapas.map((step) => [step.id, step.valor, step.pctAnterior])).toEqual([
      ['atendimentos', 3, null],
      ['cotacao', 1, 33.3],
      ['convertidos', 1, 100],
    ])
    expect(dto.funil.etapas.some((step) => (step.id as string) === 'passados')).toBe(false)
    expect(dto.totais.passagens?.valor).toBe(2)
    expect(dto.destinos.map((item) => [item.destino, item.total])).toEqual([['vendedor', 1], ['bolsao', 1]])
  })
})

describe('evolução', () => {
  it('até 31 dias: um ponto por dia; acima: por semana', () => {
    const fim = at('2026-10-31T23:00:00')
    const daily = agentEvolution([session({ iniciadoEm: at('2026-10-02T10:00:00'), encerradoEm: at('2026-10-02T11:00:00') })], [], at('2026-10-01T00:00:00'), fim)
    expect(daily.granularidade).toBe('dia')
    expect(daily.pontos).toHaveLength(31)
    expect(daily.pontos[1]).toMatchObject({ inicio: '2026-10-02', atendimentos: 1, passagens: 1 })
    const weekly = agentEvolution([], [], at('2026-09-30T00:00:00'), fim)
    expect(weekly.granularidade).toBe('semana')
    expect(weekly.pontos[0]!.inicio).toBe('2026-09-30')
    expect(weekly.pontos).toHaveLength(5)
  })
})

describe('aba completa', () => {
  const base = { inicio: at('2026-10-01T00:00:00'), fim: at('2026-10-30T23:00:00'), branchName: (id: string | null) => (id ? `Filial ${id}` : 'Sem filial') }

  it('variação contra o período anterior; sem período anterior não há comparação', () => {
    const current = [session({ id: 'a', iniciadoEm: at('2026-10-02T10:00:00') }), session({ id: 'b', iniciadoEm: at('2026-10-03T10:00:00') })]
    const withPrevious = buildSalesAgentDashboard({ ...base, sessions: current, conversions: [], previous: { sessions: [session({ id: 'x' })], conversions: [] } })
    expect(withPrevious.comparacao).toBe(true)
    expect(withPrevious.totais.atendimentos).toEqual({ valor: 2, anterior: 1, tendencia: 'alta' })
    const all = buildSalesAgentDashboard({ ...base, inicio: null, sessions: current, conversions: [], previous: null })
    expect(all.comparacao).toBe(false)
    expect(all.totais.atendimentos?.tendencia).toBe('sem_base')
  })

  it('motivos do maior para o menor, jogadas com % de aceite e grupos só com controle', () => {
    const sessions = [
      session({ id: 'a', motivo: 'produto_nao_encontrado', jogadas: [{ jogada: 'recompra', situacao: 'aceita' }, { jogada: 'volume', situacao: 'nao_oferecida' }] }),
      session({ id: 'b', motivo: 'produto_nao_encontrado', jogadas: [{ jogada: 'recompra', situacao: 'recusada' }] }),
      session({ id: 'c', motivo: 'pedido_cotacao' }),
    ]
    const dto = buildSalesAgentDashboard({ ...base, sessions, conversions: [], previous: null })
    expect(dto.motivos.map((item) => [item.motivo, item.total])).toEqual([['produto_nao_encontrado', 2], ['pedido_cotacao', 1]])
    expect(dto.jogadas.find((item) => item.jogada === 'recompra')).toMatchObject({ oferecidas: 2, aceitas: 1, taxaAceite: 50 })
    expect(dto.jogadas.find((item) => item.jogada === 'volume')).toMatchObject({ oferecidas: 0, taxaAceite: null })
    expect(dto.grupos).toBeNull()
    const withControl = buildSalesAgentDashboard({ ...base, sessions: [...sessions, session({ id: 'd', grupo: 'controle' })], conversions: [], previous: null })
    expect(withControl.grupos?.controle.atendimentos).toBe(1)
    expect(withControl.grupos?.jogadas.taxaJogadasAceitas).toBeCloseTo(33.3)
  })

  it('por filial com valor convertido das cotações atribuídas aos atendimentos da filial', () => {
    const a = session({ id: 'a', filialId: 'f1', quoteId: 'q1' })
    const b = session({ id: 'b', filialId: 'f2' })
    const dto = buildSalesAgentDashboard({ ...base, sessions: [a, b], conversions: [{ quoteId: 'q1', total: 900, aceitaEm: at('2026-10-05T10:00:00'), session: a }], previous: null })
    expect(dto.filiais.map((row) => [row.nome, row.valorConvertido, row.taxaConversao])).toEqual([['Filial f1', 900, 100], ['Filial f2', 0, 0]])
  })
})
