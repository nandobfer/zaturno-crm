import { describe, expect, it } from 'vitest'
import { classesSectionSchema, repurchaseSectionSchema, signalsSectionSchema } from '@/features/classificador/schemas'
import { normalizeCuts, normalizeWeights } from '@/features/classificador/services/weights-suggestion-service'
import { classificadorSegmentParts } from '@/features/classificador/utils/segment-text'

const messages = (result: { success: boolean; error?: { issues: Array<{ message: string }> } }) => result.error?.issues.map((issue) => issue.message) ?? []

describe('Classificador — validação da configuração', () => {
  it('pesos que somam 90% não salvam', () => {
    const result = signalsSectionSchema.safeParse({ janelaMeses: 12, pesos: { recencia: 30, frequencia: 30, valor: 20, variedade: 10, resposta: 0 } })
    expect(result.success).toBe(false)
    expect(messages(result)).toContain('Os pesos somam 90%. Ajuste para 100%.')
  })

  it('duas classes com a mesma nota mínima', () => {
    const result = classesSectionSchema.safeParse({ classes: [{ nome: 'Ouro', cor: 'amarelo', notaMin: 40 }, { nome: 'Prata', cor: 'cinza', notaMin: 40 }, { nome: 'Bronze', cor: 'laranja', notaMin: 0 }] })
    expect(messages(result)).toContain('Já existe uma classe com nota mínima 40.')
  })

  it('a classe mais baixa começa em 0; de 2 a 6 classes', () => {
    expect(classesSectionSchema.safeParse({ classes: [{ nome: 'Ouro', cor: 'amarelo', notaMin: 70 }, { nome: 'Prata', cor: 'cinza', notaMin: 10 }] }).success).toBe(false)
    expect(classesSectionSchema.safeParse({ classes: [{ nome: 'Única', cor: 'amarelo', notaMin: 0 }] }).success).toBe(false)
    expect(classesSectionSchema.safeParse({ classes: [{ nome: 'Ouro', cor: 'amarelo', notaMin: 70 }, { nome: 'Base', cor: 'cinza', notaMin: 0 }] }).success).toBe(true)
  })

  it('tolerância até 50% e mínimo de compras de 2 a 12', () => {
    expect(repurchaseSectionSchema.safeParse({ periodoMeses: 12, tolerancia: 60, minimoCompras: 2 }).success).toBe(false)
    expect(repurchaseSectionSchema.safeParse({ periodoMeses: 24, tolerancia: 20, minimoCompras: 1 }).success).toBe(false)
    expect(repurchaseSectionSchema.safeParse({ periodoMeses: 24, tolerancia: 20, minimoCompras: 3 }).success).toBe(true)
  })
})

describe('Classificador — sugestão de pesos e cortes', () => {
  it('pesos sugeridos viram inteiros que somam 100', () => {
    const pesos = normalizeWeights({ recencia: 1, frequencia: 1, valor: 1 })
    expect(Object.values(pesos).reduce((sum, value) => sum + value, 0)).toBe(100)
    expect(pesos.variedade).toBe(0)
  })

  it('cortes: da maior para a menor, a última em 0, sem repetição', () => {
    expect(normalizeCuts([30, 75, 5], 3)).toEqual([75, 30, 0])
    expect(normalizeCuts([50, 50, 0], 3)).toBeNull()
    expect(normalizeCuts([50], 3)).toBeNull()
  })
})

describe('Classificador — resumo do segmento', () => {
  it('mostra as classes e os motivos usados', () => {
    const names = new Map([['o', 'Ouro'], ['p', 'Prata']])
    expect(classificadorSegmentParts({ classes: ['o', 'p'], indicados: { motivos: ['recompra_produto', 'compra_familia'] } }, names)).toEqual([
      'Classes: Ouro, Prata',
      'Indicados: Recompra do produto, Compra a família',
    ])
  })
})
