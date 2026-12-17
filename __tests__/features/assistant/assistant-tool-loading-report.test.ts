import { describe, expect, it } from 'vitest'
import { matchUsage, stepsCacheRatio, summarizeRows, usageCacheRatio, usageInputOf, type ReportRow, type ReportUsage } from '@/features/assistant/tool-loading-report'

/** Relatório de cache (ZC-91): só correspondências inequívocas entre resposta e consumo, e o total de entrada real. */

const row = (createdAt: string, durationMs: number, extra: Partial<ReportRow> = {}): ReportRow => ({ createdAt, durationMs, model: 'command-code/deepseek', status: 'complete', usage: null, parts: [], toolStats: { modo: 'dynamic', etapas: 1, tokensEntradaPorEtapa: [] }, ...extra })
const log = (startedAt: string, details: ReportUsage['tokenDetails'], inputTokens: number | null = null): ReportUsage => ({ provider: 'command-code', model: 'deepseek', startedAt, inputTokens, tokenDetails: details })

describe('relatório da entrega das ferramentas', () => {
  it('cache pelo consumo usa o total de entrada: tokens gravados no cache contam no denominador', () => {
    const withWrite = log('2026-12-17T12:00:00Z', { noCache: 1_000, cacheRead: 9_000, cacheWrite: 10_000 }, 20_000)
    expect(usageCacheRatio([withWrite])).toBeCloseTo(0.45)
    // Sem o total: reconstrói só com os três componentes; faltando algum, fica fora (indisponível).
    expect(usageInputOf({ ...withWrite, inputTokens: null })).toBe(20_000)
    expect(usageInputOf({ ...withWrite, inputTokens: null, tokenDetails: { noCache: 1_000, cacheRead: 9_000, cacheWrite: null } })).toBeNull()
    expect(usageCacheRatio([{ ...withWrite, inputTokens: null, tokenDetails: { noCache: 1_000, cacheRead: 9_000 } }])).toBeNull()
  })

  it('duas sessões simultâneas com o mesmo modelo: a correspondência é ambígua e fica fora (sem atribuir o cache da outra)', () => {
    const roteiro = row('2026-12-17T12:01:00Z', 60_000)
    const outra = row('2026-12-17T12:01:10Z', 60_000)
    const usage = [log('2026-12-17T12:00:05Z', { noCache: 9_000, cacheRead: 1_000 }, 10_000), log('2026-12-17T12:00:15Z', { noCache: 100, cacheRead: 9_900 }, 10_000)]
    // Só a sessão do roteiro foi selecionada, mas o consumo da outra pessoa está na janela.
    const onlyRoteiro = matchUsage([roteiro], usage)
    expect(onlyRoteiro.matched.size).toBe(0)
    expect(onlyRoteiro.ambiguous.has(roteiro)).toBe(true)
    const both = matchUsage([roteiro, outra], usage)
    expect(both.matched.size).toBe(0)
    expect(summarizeRows('ZC-88 dynamic', [roteiro], onlyRoteiro)).toContain('— (0 turnos; 1 ambíguos fora)')
  })

  it('turno sozinho na janela: casa com o seu registro; registro candidato de duas respostas n\u00e3o casa com nenhuma', () => {
    const turno = row('2026-12-17T12:01:00Z', 30_000)
    const usage = [log('2026-12-17T12:00:40Z', { noCache: 2_000, cacheRead: 8_000, cacheWrite: 0 }, 10_000)]
    const result = matchUsage([turno], usage)
    expect(result.matched.get(turno)).toBe(usage[0])
    expect(summarizeRows('ZC-88 dynamic', [turno], result)).toContain('80% (1 turnos)')
    const vizinho = row('2026-12-17T12:01:05Z', 30_000)
    expect(matchUsage([turno, vizinho], usage).matched.size).toBe(0)
  })

  it('ZC-91: o cache por turno vem medido do pr\u00f3prio turno', () => {
    expect(stepsCacheRatio([{ primeiroTrechoMs: 100, entrada: 1_000, cacheLido: 900 }, { primeiroTrechoMs: 50, entrada: 1_000, cacheLido: null }])).toBeCloseTo(0.9)
  })
})
