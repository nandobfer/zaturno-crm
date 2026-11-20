import { describe, expect, it } from 'vitest'
import { buildCampaignHistory, currentApproval, type NamedApprovalStep } from '@/features/campaigns/utils/campaign-history'
import { goalActuals, goalProgress } from '@/features/campaigns/utils/goal-progress'
import { formatGoalValue, goalTypeKey } from '@/features/goal-types/constants'
import type { ICampaignGoal } from '@/lib/db/models/Campaign'

const step = (acao: NamedApprovalStep['acao'], em: string, observacao: string | null = null): NamedApprovalStep => ({ acao, userNome: acao === 'autoaprovar' ? 'Ana' : 'Bruno', observacao, em })

describe('histórico e aprovação da campanha', () => {
  it('histórico em ordem: criação, envio, devolução com observação, retirada e aprovação', () => {
    const items = buildCampaignHistory({ em: '2026-10-01T10:00:00.000Z', nome: 'Ana' }, [
      step('submeter', '2026-10-02T10:00:00.000Z'),
      step('devolver', '2026-10-03T10:00:00.000Z', 'Ajustar o público'),
      step('retirar', '2026-10-04T10:00:00.000Z'),
      step('autoaprovar', '2026-10-05T10:00:00.000Z', 'Gerente de férias'),
    ])
    expect(items.map((item) => item.label)).toEqual(['Criada', 'Enviada para aprovação', 'Devolvida', 'Retirada da aprovação', 'Autoaprovada'])
    expect(items[2]).toMatchObject({ observacao: 'Ajustar o público', userNome: 'Bruno' })
    expect(items[0]).toMatchObject({ userNome: 'Ana', acao: 'criar' })
  })

  it('aprovação em vigor: a última; autoaprovação traz a justificativa; nova submissão invalida a anterior', () => {
    expect(currentApproval([step('submeter', 'a'), step('aprovar', 'b')])).toEqual({ por: 'Bruno', em: 'b', auto: false, justificativa: null })
    expect(currentApproval([step('submeter', 'a'), step('autoaprovar', 'b', 'Urgente')])).toEqual({ por: 'Ana', em: 'b', auto: true, justificativa: 'Urgente' })
    expect(currentApproval([step('aprovar', 'a'), step('submeter', 'b')])).toBeNull()
    expect(currentApproval([])).toBeNull()
  })
})

const row = (over: Partial<{ contatado: boolean; convertido: boolean; convertidoEm: Date | null; valor: number }> = {}) => ({ contatado: true, convertido: false, convertidoEm: null, valor: 0, ...over })
const goal = (over: Partial<ICampaignGoal>): ICampaignGoal => ({ goalTypeId: 'a1a1a1a1a1a1a1a1a1a1a1a1' as never, nome: 'Meta', tipoValor: 'percentual', metrica: null, valor: 10, ...over })

describe('metas × realizado', () => {
  it('financeira soma o convertido até a data fim; conversão sobre os acionados; acionamento sobre o público', () => {
    const fim = new Date('2026-10-31T23:59:59.999-03:00')
    const rows = [
      row({ convertido: true, convertidoEm: new Date('2026-10-20T12:00:00Z'), valor: 1000 }),
      row({ convertido: true, convertidoEm: new Date('2026-11-05T12:00:00Z'), valor: 500 }),
      row(),
      row({ contatado: false }),
    ]
    expect(goalActuals(rows, fim)).toEqual({ financeira: 1000, conversao: 33.3, acionamento: 75 })
    expect(goalActuals([], fim)).toEqual({ financeira: 0, conversao: null, acionamento: null })
  })


  it('progresso por meta: calculada usa a métrica; personalizada usa o realizado informado; atingida a partir de 100%', () => {
    const actuals = { financeira: 150_000, conversao: 10, acionamento: 96 }
    const [financeira, conversao, manual, semRealizado] = goalProgress(
      [
        goal({ metrica: 'financeira', tipoValor: 'moeda', valor: 150_000 }),
        goal({ metrica: 'conversao', valor: 20 }),
        goal({ nome: 'Visitas', tipoValor: 'numero', valor: 40, realizado: 10 }),
        goal({ nome: 'Brindes', tipoValor: 'numero', valor: 5 }),
      ],
      actuals,
    )
    expect(financeira).toMatchObject({ realizado: 150_000, progresso: 1, atingida: true, manual: false })
    expect(conversao).toMatchObject({ realizado: 10, progresso: 0.5, atingida: false })
    expect(manual).toMatchObject({ realizado: 10, progresso: 0.25, manual: true })
    expect(semRealizado).toMatchObject({ realizado: null, progresso: null, atingida: false })
    // Antes da aprovação: calculadas sem realizado.
    expect(goalProgress([goal({ metrica: 'acionamento', valor: 95 })], null)[0]).toMatchObject({ realizado: null })
  })

  it('formato do valor pelo tipo e chave de unicidade do nome', () => {
    expect(formatGoalValue(150000, 'moeda')).toMatch(/R\$\s?150\.000,00/)
    expect(formatGoalValue(20, 'percentual')).toBe('20%')
    expect(formatGoalValue(1500, 'numero')).toBe('1.500')
    expect(goalTypeKey('  Meta de  Conversão ')).toBe('meta de conversao')
  })
})
