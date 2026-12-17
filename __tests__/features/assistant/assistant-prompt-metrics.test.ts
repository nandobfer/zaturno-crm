import { describe, expect, it } from 'vitest'
import { comparePromptState, frozenMemoryOf, promptHashes, shouldReloadMemories } from '@/features/assistant/server/prompt-state'
import { createStepRecorder } from '@/features/assistant/server/turn-metrics'

/** Estabilidade das instruções (hashes por componente) e medição por etapa do turno (ZC-91). */

const components = { base: 'b', empresa: 'Empresa Acme', memorias: 'm', skills: 's', catalogo: 'c', ferramentas: 'f' }

describe('estado das instruções', () => {
  it('compara por hash e aponta só os componentes que mudaram', () => {
    const hashes = promptHashes(components)
    expect(JSON.stringify(hashes)).not.toContain('Acme')
    const previous = { hashes, memoryBlock: 'm', memoryCompanyId: null }
    expect(comparePromptState(previous, hashes)).toEqual({ instrucoesMudaram: false, ferramentasMudaram: false, motivosMudanca: [] })
    expect(comparePromptState(previous, promptHashes({ ...components, empresa: 'Outra' }))).toEqual({ instrucoesMudaram: true, ferramentasMudaram: false, motivosMudanca: ['empresa'] })
    expect(comparePromptState(previous, promptHashes({ ...components, ferramentas: 'g' }))).toEqual({ instrucoesMudaram: false, ferramentasMudaram: true, motivosMudanca: ['ferramentas'] })
    expect(comparePromptState(null, hashes).motivosMudanca).toEqual(['primeiro-turno'])
  })

  it('memórias congeladas: relê só sem bloco, na troca de empresa ou no corte do histórico', () => {
    const previous = { hashes: {}, memoryBlock: '', memoryCompanyId: 'c1' }
    expect(shouldReloadMemories(null, 'c1', false)).toBe(true)
    expect(shouldReloadMemories(previous, 'c1', false)).toBe(false)
    expect(shouldReloadMemories(previous, 'c2', false)).toBe(true)
    expect(shouldReloadMemories(previous, 'c1', true)).toBe(true)
    // A última leitura falhou sem cache: tenta de novo.
    expect(shouldReloadMemories({ ...previous, memoryOk: false }, 'c1', false)).toBe(true)
  })

  it('falha sem cache: mantém o bloco anterior só da MESMA empresa e marca para tentar de novo; leitura boa ou do cache congela', () => {
    const previous = { hashes: {}, memoryBlock: 'Memória da Acme', memoryCompanyId: 'c1' }
    const failed = { block: '', source: 'none' as const }
    expect(frozenMemoryOf(previous, 'c1', failed)).toEqual({ memoryBlock: 'Memória da Acme', memoryOk: false })
    expect(frozenMemoryOf(previous, 'c2', failed)).toEqual({ memoryBlock: '', memoryOk: false })
    expect(frozenMemoryOf(null, 'c1', failed)).toEqual({ memoryBlock: '', memoryOk: false })
    expect(frozenMemoryOf(previous, 'c1', { block: 'Nova', source: 'cache' })).toEqual({ memoryBlock: 'Nova', memoryOk: true })
    expect(frozenMemoryOf(previous, 'c1', { block: '', source: 'live' })).toEqual({ memoryBlock: '', memoryOk: true })
  })
})

describe('medição por etapa', () => {
  it('primeiro trecho, primeiro texto, duração e tokens (entrada, cache, raciocínio, saída) por etapa', () => {
    let now = 0
    const recorder = createStepRecorder(() => now)
    // Ordem real da SDK: a chamada começa, o provedor demora, e o start-step chega junto com o 1º trecho.
    recorder.markCallStart()
    now = 800
    recorder.onPart({ type: 'start-step' })
    recorder.onPart({ type: 'reasoning-delta' })
    now = 1_500
    recorder.onPart({ type: 'text-delta', text: 'Olá' })
    now = 2_000
    recorder.onPart({ type: 'finish-step', usage: { inputTokens: 100, inputTokenDetails: { cacheReadTokens: 95 }, outputTokens: 10, outputTokenDetails: { reasoningTokens: 4 } } })
    recorder.markCallStart()
    now = 2_300
    recorder.onPart({ type: 'start-step' })
    recorder.onPart({ type: 'tool-input-start' })
    now = 2_600
    recorder.onPart({ type: 'finish-step', usage: { inputTokens: 120 } })
    expect(recorder.steps()).toEqual([
      { primeiroTrechoMs: 800, primeiroTextoMs: 1_500, duracaoMs: 2_000, entrada: 100, cacheLido: 95, raciocinio: 4, saida: 10 },
      { primeiroTrechoMs: 300, primeiroTextoMs: null, duracaoMs: 600, entrada: 120, cacheLido: null, raciocinio: null, saida: null },
    ])
  })

  it('provedor que não emite o início da etapa: a etapa entra sem tempos, com os tokens', () => {
    const recorder = createStepRecorder(() => 0)
    recorder.onPart({ type: 'finish-step', usage: { inputTokens: 50 } })
    expect(recorder.steps()).toEqual([{ primeiroTrechoMs: null, primeiroTextoMs: null, duracaoMs: null, entrada: 50, cacheLido: null, raciocinio: null, saida: null }])
  })
})
