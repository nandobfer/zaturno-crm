import { describe, expect, it } from 'vitest'
import {
  configDiff,
  enforceDocumentLimit,
  sanitize,
  simulationLogDays,
  simulationPurgeAt,
  stableHash,
  TRUNCATED_MARK,
  TruncationTracker,
} from '@/features/sales-agent/utils/simulation-log-limits'
import { buildSimulationLogDocument, withSavedConfig } from '@/features/sales-agent/services/simulation-log/record'
import { jsonSize } from '@/features/sales-agent/utils/simulation-log-limits'
import { createSimulationCollector } from '@/features/sales-agent/services/simulation-log/collector'

/** ZC-70: regras puras do log do Simulador (retenção, cortes, sanitização, comparação da configuração). */

const DAY = 24 * 60 * 60 * 1000

describe('retenção', () => {
  it('padrão 7 dias quando ausente, nulo ou fora da faixa; o valor configurado vale', () => {
    expect(simulationLogDays(null)).toBe(7)
    expect(simulationLogDays({})).toBe(7)
    expect(simulationLogDays({ simulatorLogDays: null })).toBe(7)
    expect(simulationLogDays({ simulatorLogDays: 0 })).toBe(7)
    expect(simulationLogDays({ simulatorLogDays: 366 })).toBe(7)
    expect(simulationLogDays({ simulatorLogDays: 2.5 })).toBe(7)
    expect(simulationLogDays({ simulatorLogDays: 1 })).toBe(1)
    expect(simulationLogDays({ simulatorLogDays: 365 })).toBe(365)
  })

  it('prazo = gravação + dias', () => {
    const now = new Date('2026-11-27T12:00:00Z')
    expect(simulationPurgeAt(now, 7).getTime() - now.getTime()).toBe(7 * DAY)
    expect(simulationPurgeAt(now, 1).toISOString()).toBe('2026-11-28T12:00:00.000Z')
  })
})

describe('cortes', () => {
  it('campo longo é cortado com a marca e o caminho registrado', () => {
    const tracker = new TruncationTracker()
    expect(tracker.text('a', 'curto', 10)).toBe('curto')
    expect(tracker.text('b', 'x'.repeat(20), 10)).toBe('x'.repeat(10) + TRUNCATED_MARK)
    expect(tracker.value('c', { grande: 'y'.repeat(50) }, 20)).toEqual(expect.stringContaining(TRUNCATED_MARK))
    expect(tracker.campos).toEqual(['b', 'c'])
  })

  it('teto do documento corta primeiro as saídas das ferramentas', () => {
    const doc = { chamadas: [{ tentativas: [{ passos: [{ ferramentas: [{ entrada: 'e', saida: 'z'.repeat(5000) }] }] }] }] }
    const tracker = new TruncationTracker()
    enforceDocumentLimit(doc, tracker, 1000)
    expect(doc.chamadas[0]!.tentativas[0]!.passos[0]!.ferramentas[0]).toEqual({ entrada: 'e', saida: TRUNCATED_MARK })
    expect(tracker.campos).toEqual(['chamadas.0.tentativas.0.passos.0.ferramentas.0.saida'])
  })

  it('F2: a última tentativa e a comparação da configuração também entram no teto, e o tamanho final cabe', () => {
    const collector = createSimulationCollector({ companyId: 'c', userId: 'u', perfis: [], viewAs: false, sessaoId: 's', turno: 1, configOrigem: 'editor' })
    collector.observer.onPrompt({ instrucoes: 'i'.repeat(40_000), prompt: 'p'.repeat(40_000) })
    // Uma tentativa só (a última), com muitas entradas grandes de ferramenta: os dois cortes antigos não bastam.
    const ferramentas = Array.from({ length: 40 }, (_, index) => ({ nome: `f${index}`, entrada: 'e'.repeat(40_000), saida: null, durationMs: 1 }))
    collector.observer.onAttempt({ provider: 'gemini', model: 'm', variant: null, reserva: false, ok: true, erro: null, falha: null, durationMs: 1, tokens: null, costUsd: null, custo: null, passos: [{ ferramentas, texto: '', finishReason: 'stop', tokens: { input: null, noCache: null, cacheRead: null, cacheWrite: null, output: null, reasoning: null } }] })
    collector.draft.config = { geral: { nome: 'n'.repeat(40_000) } }
    const max = 200_000
    const doc = buildSimulationLogDocument(collector.draft)
    const final = withSavedConfig(doc, { geral: { nome: 'outro'.repeat(10_000) } }, max)
    expect(jsonSize(final)).toBeLessThanOrEqual(max)
    expect(final.truncado).toBe(true)
    expect(final.truncadoCampos).toContain('chamadas.0.tentativas.0.passos')
    expect(final.chamadas[0]!.tentativas[0]!.passos).toEqual([])
  })

  it('F2: último degrau — mesmo com tudo grande, sobram só os campos escalares e o documento cabe', () => {
    const collector = createSimulationCollector({ companyId: 'c', userId: 'u', perfis: [], viewAs: false, sessaoId: 's', turno: 1, configOrigem: 'editor' })
    collector.draft.entrada = { historico: 'h'.repeat(50_000) }
    collector.draft.resultado = { painel: 'r'.repeat(50_000) }
    collector.draft.ferramentas = [{ resultado: 'f'.repeat(50_000) }]
    const final = withSavedConfig(buildSimulationLogDocument(collector.draft), null, 5_000)
    expect(jsonSize(final)).toBeLessThanOrEqual(5_000)
    expect(final.truncadoCampos).toEqual(expect.arrayContaining(['resultado', 'entrada', 'ferramentas']))
  })

  it('prompt acima do teto sai cortado e o documento marca truncado', () => {
    const collector = createSimulationCollector({ companyId: 'c', userId: 'u', perfis: [], viewAs: false, sessaoId: 's', turno: 1, configOrigem: 'salva' })
    collector.observer.onPrompt({ instrucoes: 'i', prompt: 'p'.repeat(200_001) })
    const doc = buildSimulationLogDocument(collector.draft)
    expect(doc.truncado).toBe(true)
    expect(doc.truncadoCampos).toEqual(['chamadas.0.prompt'])
    expect(String(doc.chamadas[0]!.prompt).endsWith(TRUNCATED_MARK)).toBe(true)
  })
})

describe('sanitização e configuração', () => {
  it('remove segredos aninhados e mantém contagens de tokens', () => {
    const clean = sanitize({ apiKey: 'k', a: { appToken: 't', senha: 's', tokens: { input: 1 }, maxOutputTokens: 10, apiKeyId: 'id' }, lista: [{ authorization: 'Bearer x', ok: 1 }] })
    expect(clean).toEqual({ a: { tokens: { input: 1 }, maxOutputTokens: 10 }, lista: [{ ok: 1 }] })
  })

  it('hash estável (ordem das chaves não importa) e diferença por caminho', () => {
    expect(stableHash({ a: 1, b: { c: 2 } })).toBe(stableHash({ b: { c: 2 }, a: 1 }))
    expect(configDiff({ geral: { nome: 'A', tom: 'x' }, lista: [1] }, { geral: { nome: 'B', tom: 'x' }, lista: [1, 2] })).toEqual([
      { caminho: 'geral.nome', salvo: 'A', usado: 'B' },
      { caminho: 'lista', salvo: [1], usado: [1, 2] },
    ])
    expect(configDiff({ a: 1 }, { a: 1 })).toEqual([])
  })
})
