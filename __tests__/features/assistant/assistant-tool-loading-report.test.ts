import { describe, expect, it } from 'vitest'
import { legacyWindowLines, matchUsage, stepsCacheRatio, summarizeRows, usageCacheRatio, usageInputOf, type ReportRow, type ReportUsage } from '@/features/assistant/tool-loading-report'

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

  it('registro sem referência nunca é atribuído ao turno escolhido (órfão de conversa excluída, ou de turno cujo consumo falhou)', () => {
    // O consumo do turno escolhido falhou; o único registro na janela é de uma conversa já excluída (sem resposta).
    const escolhido = row('2026-12-17T12:01:00Z', 60_000, { _id: 'm1' })
    const orfao = log('2026-12-17T12:00:30Z', { noCache: 100, cacheRead: 9_900 }, 10_000)
    const matched = matchUsage([escolhido], [orfao])
    expect(matched.size).toBe(0)
    expect(summarizeRows('ZC-88 dynamic', [escolhido], matched)).toContain('— (0 turnos)')
    // Ele só aparece no agregado da janela, sem atribuição.
    const window = legacyWindowLines([orfao]).join('\n')
    expect(window).toContain('sem atribuição a sessão ou turno')
    expect(window).toContain('| command-code/deepseek | 1 | 99% |')
  })

  it('agregado da janela: só os registros sem referência, por provedor/modelo, sobre o total de entrada', () => {
    const usage = [log('2026-12-17T12:00:05Z', { noCache: 1_000, cacheRead: 9_000, cacheWrite: 10_000 }, 20_000), { ...log('2026-12-17T12:00:15Z', { noCache: 0, cacheRead: 10_000 }, 10_000), turnRef: 'm9' }]
    const window = legacyWindowLines(usage).join('\n')
    expect(window).toContain('| command-code/deepseek | 1 | 45% |')
    expect(legacyWindowLines([usage[1]!])).toEqual([])
  })

  it('ZC-91: o consumo casa pela referência do turno, sem heurística; sem o registro fica indisponível', () => {
    const steps = { modo: 'dynamic', etapas: 1, tokensEntradaPorEtapa: [1_000], etapasDetalhe: [{ primeiroTrechoMs: 1, entrada: 1_000, cacheLido: 900 }] }
    const novo = row('2026-12-17T12:01:00Z', 60_000, { _id: 'm1', toolStats: steps })
    const semRegistro = row('2026-12-17T12:01:05Z', 60_000, { _id: 'm2', toolStats: steps })
    const usage = [{ ...log('2026-12-17T12:00:30Z', { noCache: 200, cacheRead: 800 }, 1_000), turnRef: 'm1' }, log('2026-12-17T12:00:40Z', { noCache: 0, cacheRead: 1_000 }, 1_000)]
    const matched = matchUsage([novo, semRegistro], usage)
    expect(matched.get(novo)).toEqual([usage[0]])
    expect(matched.has(semRegistro)).toBe(false)
    expect(summarizeRows('ZC-91 dynamic', [novo], matched)).toContain('80% (1 turnos)')
  })

  it('ZC-91: o cache por turno vem medido do pr\u00f3prio turno', () => {
    expect(stepsCacheRatio([{ primeiroTrechoMs: 100, entrada: 1_000, cacheLido: 900 }, { primeiroTrechoMs: 50, entrada: 1_000, cacheLido: null }])).toBeCloseTo(0.9)
  })
})
