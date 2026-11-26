import { describe, expect, it } from 'vitest'
import { averageFrequencyDays, classFor, rankScores, rawSignals, repurchaseFor, varietyCount, weightedScore, windowStart } from '@/features/classificador/engine/scoring'
import { cooccurrence } from '@/features/classificador/services/affinity-suggestion-service'
import { classifyBase } from '@/features/classificador/engine/classify-base'
import { previewCounts } from '@/features/classificador/engine/preview'
import { affinityMap, compareIndicated, indicationReason } from '@/features/classificador/engine/indication'
import { missingMessage, missingToEnable } from '@/features/classificador/engine/enable-rules'
import { DEFAULT_WEIGHTS } from '@/features/classificador/constants'

const NOW = new Date('2026-10-20T12:00:00Z')
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const CLASSES = [
  { id: 'ouro', nome: 'Ouro', cor: 'amarelo', notaMin: 70 },
  { id: 'prata', nome: 'Prata', cor: 'cinza', notaMin: 40 },
  { id: 'bronze', nome: 'Bronze', cor: 'laranja', notaMin: 0 },
]

describe('Classificador — nota e classe', () => {
  it('classes padrão: nota 72 é Ouro e 39 é Bronze; sem nota fica "Sem classe"', () => {
    expect(classFor(72, CLASSES)?.nome).toBe('Ouro')
    expect(classFor(39, CLASSES)?.nome).toBe('Bronze')
    expect(classFor(40, CLASSES)?.nome).toBe('Prata')
    expect(classFor(null, CLASSES)).toBeNull()
  })

  it('nota por posição: o melhor da base fica com 100, empatados com a mesma nota', () => {
    expect(rankScores([10, 20, 30], true)).toEqual([0, 50, 100])
    expect(rankScores([5, 5, 9], true)).toEqual([0, 0, 100])
    // Recência: menos dias, mais pontos.
    expect(rankScores([10, 200], false)).toEqual([100, 0])
    expect(rankScores([7], true)).toEqual([100])
  })

  it('nota do cliente é a média ponderada pelos pesos', () => {
    expect(weightedScore({ recencia: 100, frequencia: 50, valor: 0, variedade: 100, resposta: 0 }, DEFAULT_WEIGHTS)).toBe(55)
  })

  it('sinais brutos: compras distintas por nota, variedade só com produtos do catálogo', () => {
    const raw = rawSignals(
      [
        { data: daysAgo(20), nota: 'n1', productId: 'p1', valor: 100 },
        { data: daysAgo(20), nota: 'n1', productId: 'p2', valor: 50 },
        { data: daysAgo(100), nota: 'n2', productId: null, valor: 30 },
      ],
      { now: NOW, since: windowStart(NOW, 12), familyOf: (id) => (id === 'p1' ? 'Pneus' : 'Rodas') },
    )
    expect(raw).toEqual({ recenciaDias: 20, frequencia: 2, valor: 180, variedade: 2, resposta: 0 })
  })

  it('cliente sem compra na janela não recebe nota e fica "Sem classe"', () => {
    const result = classifyBase({
      clients: [
        { id: 'a', ultimaCompraEm: daysAgo(10), frequencia12m: 30, frequencia24m: 30 },
        { id: 'b', ultimaCompraEm: daysAgo(500), frequencia12m: null, frequencia24m: null },
      ],
      purchasesByClient: new Map([['a', [{ data: daysAgo(10), nota: 'x', productId: null, valor: 10 }]], ['b', [{ data: daysAgo(500), nota: 'y', productId: null, valor: 10 }]]]),
      familyOf: () => null,
      config: { janelaMeses: 12, pesos: DEFAULT_WEIGHTS, classes: CLASSES, recompra: { periodoMeses: 12, tolerancia: 20 } },
      now: NOW,
    })
    expect(result.get('a')).toMatchObject({ nota: 100, classeId: 'ouro' })
    expect(result.get('b')).toMatchObject({ nota: null, classeId: null, recompra: 'sem_ciclo' })
  })
})



describe('Classificador — pares de produtos afins', () => {
  const active = new Set(['p1', 'p2', 'p3'])


  it('fonte `itens` continua contando os produtos do cliente em todo o histórico', () => {
    const byClient = new Map([['c1', new Set(['p1', 'p3'])], ['c2', new Set(['p1', 'p3'])]])
    expect(cooccurrence(byClient, active, new Set())).toEqual([{ produtoA: 'p1', produtoB: 'p3', clientes: 2 }])
  })
})

describe('Classificador — recompra', () => {
  const at = (dias: number) => repurchaseFor({ ultimaCompraEm: daysAgo(dias), frequenciaDias: 90, tolerancia: 20, now: NOW })

  it('frequência de 90 dias e tolerância de 20%: 80 → momento, 120 → atrasado, 50 → aguardando', () => {
    expect(at(80).status).toBe('momento')
    expect(at(120).status).toBe('atrasado')
    expect(at(50).status).toBe('aguardando')
    expect(at(72).status).toBe('momento')
    expect(at(108).status).toBe('momento')
  })

  it('próxima compra prevista = última compra + frequência média', () => {
    expect(at(80).proximaCompraEm?.toISOString()).toBe(new Date(daysAgo(80).getTime() + 90 * 86_400_000).toISOString())
  })

  it('sem histórico suficiente fica "Sem ciclo", sem previsão', () => {
    expect(repurchaseFor({ ultimaCompraEm: daysAgo(10), frequenciaDias: null, tolerancia: 20, now: NOW })).toEqual({ status: 'sem_ciclo', proximaCompraEm: null })
  })

  it('frequência calculada pelo CRM respeita o mínimo de compras configurado', () => {
    const dates = [daysAgo(10), daysAgo(40), daysAgo(70)]
    expect(averageFrequencyDays(dates, windowStart(NOW, 12), NOW)).toBe(30)
    expect(averageFrequencyDays(dates, windowStart(NOW, 12), NOW, 4)).toBeNull()
    expect(averageFrequencyDays([daysAgo(10)], windowStart(NOW, 12), NOW)).toBeNull()
  })
})

describe('Classificador — prévia', () => {
  it('conta quem sobe e quem desce sem gravar nada', () => {
    const counts = previewCounts({
      current: new Map([['a', { classeId: 'prata', recompra: 'momento' as const }], ['b', { classeId: 'ouro', recompra: 'aguardando' as const }]]),
      next: new Map([['a', { classeId: 'ouro', recompra: 'momento' as const }], ['b', { classeId: 'bronze', recompra: 'aguardando' as const }]]),
      currentClasses: CLASSES,
      nextClasses: CLASSES,
    })
    expect(counts.sobem).toBe(1)
    expect(counts.descem).toBe(1)
    expect(counts.classes.find((row) => row.id === 'ouro')).toEqual({ id: 'ouro', atual: 1, nova: 1 })
  })
})

describe('Classificador — indicação', () => {
  const families: Record<string, string> = { d2: 'X MULTI', d3: 'X MULTI', a: 'Câmaras', b: 'Rodas' }
  const context = (afins: Array<{ produtoA: string; produtoB: string }> = []) => ({ produtos: [{ id: 'd2', familia: 'X MULTI' }], afins: affinityMap(afins), familyOf: (id: string) => families[id] ?? null })

  it('Recompra do produto: comprou o produto da campanha e está atrasado', () => {
    expect(indicationReason({ produtos: new Set(['d2']), recompra: 'atrasado' }, context())).toBe('recompra_produto')
  })

  it('Compra a família: comprou outro produto da família e está no momento de recompra', () => {
    expect(indicationReason({ produtos: new Set(['d3']), recompra: 'momento' }, context())).toBe('compra_familia')
  })

  it('aguardando não é indicado por produto nem por família', () => {
    expect(indicationReason({ produtos: new Set(['d2']), recompra: 'aguardando' }, context())).toBeNull()
    expect(indicationReason({ produtos: new Set(['d3']), recompra: 'sem_ciclo' }, context())).toBeNull()
  })

  it('Afinidade: par ativo com o produto da campanha, sem comprar a família', () => {
    expect(indicationReason({ produtos: new Set(['a']), recompra: 'aguardando' }, context([{ produtoA: 'a', produtoB: 'd2' }]))).toBe('afinidade')
    // Sem par (ex.: par inativo fora da lista), não indica.
    expect(indicationReason({ produtos: new Set(['a']), recompra: 'aguardando' }, context())).toBeNull()
  })

  it('ordena pelo motivo e, dentro dele, pela nota', () => {
    const list = [
      { motivo: 'afinidade' as const, nota: 99 },
      { motivo: 'recompra_produto' as const, nota: 10 },
      { motivo: 'recompra_produto' as const, nota: 80 },
    ].sort(compareIndicated)
    expect(list.map((item) => `${item.motivo}:${item.nota}`)).toEqual(['recompra_produto:80', 'recompra_produto:10', 'afinidade:99'])
  })
})

describe('Classificador — ligar', () => {
  it('sem compra nos últimos 12 meses continua desligado e diz o que falta', () => {
    const missing = missingToEnable({ comprasUltimos12Meses: false, pesos: DEFAULT_WEIGHTS, classes: 3 })
    expect(missing.map((item) => item.tab)).toEqual(['sinais'])
    expect(missingMessage(missing)).toBe('Para ligar o Classificador, falta: ao menos uma compra nos últimos 12 meses.')
  })

  it('pesos fora de 100% e menos de 2 classes também faltam', () => {
    const missing = missingToEnable({ comprasUltimos12Meses: true, pesos: { ...DEFAULT_WEIGHTS, valor: 20 }, classes: 1 })
    expect(missingMessage(missing)).toBe('Para ligar o Classificador, falta: pesos que somem 100% e ao menos 2 classes.')
  })
})
