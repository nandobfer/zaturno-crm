import { describe, expect, it, vi } from 'vitest'
import { createEngineChain } from '@/lib/web-search/chain'
import type { SearchEngineId } from '@/lib/web-search/registry'
import type { WebSearchEngine, WebSearchOutcome, WebSearchResult } from '@/lib/web-search/types'

/** ZC-85: lista ordenada de motores (principal + reservas), como o fallback dos provedores de IA. */

const query = { consulta: 'distribuidoras em Campinas', quantidade: 3 }
const ok = (titulo: string): WebSearchOutcome<WebSearchResult[]> => ({ ok: true, data: [{ titulo, url: `https://${titulo}.com`, texto: '' }], durationMs: 1 })
const fail = (tipo: 'indisponivel' | 'erro'): WebSearchOutcome<WebSearchResult[]> => ({ ok: false, error: tipo, durationMs: 1, tipo })

function engine(search: WebSearchEngine['search']): WebSearchEngine {
  return { search: vi.fn(search), contents: vi.fn(async () => ({ ok: true as const, data: [], durationMs: 1 })) }
}

function chain(ids: SearchEngineId[], engines: Record<SearchEngineId, WebSearchEngine>, configured: Partial<Record<SearchEngineId, boolean>> = {}) {
  return createEngineChain(ids, { engineOf: (id) => engines[id], isConfigured: async (id) => configured[id] ?? true })
}

describe('lista de motores de busca', () => {
  it('Exa.ai sem configuração: o Nativo de reserva atende na mesma chamada, com o motor informado', async () => {
    const exa = engine(async () => ok('exa'))
    const nativo = engine(async () => ok('nativo'))
    const result = await chain(['exa', 'nativo'], { exa, nativo }, { exa: false }).search(query)
    expect(result).toMatchObject({ ok: true, motor: 'Nativo', data: [{ titulo: 'nativo' }] })
    expect(exa.search).not.toHaveBeenCalled()
  })

  it('Nativo sem busca no modelo: o Exa.ai de reserva atende; o Nativo fica pulado até a troca de modelo', async () => {
    const exa = engine(async () => ok('exa'))
    const nativo = engine(async () => fail('indisponivel'))
    const list = chain(['nativo', 'exa'], { exa, nativo })
    expect(await list.search(query)).toMatchObject({ ok: true, motor: 'Exa.ai' })
    await list.search(query)
    expect(nativo.search).toHaveBeenCalledTimes(1)
    list.resetAttempt()
    await list.search(query)
    expect(nativo.search).toHaveBeenCalledTimes(2)
  })

  it('falha passageira não pula o motor: a próxima chamada tenta o principal de novo', async () => {
    const exa = engine(vi.fn<WebSearchEngine['search']>().mockResolvedValueOnce(fail('erro')).mockResolvedValue(ok('exa')))
    const nativo = engine(async () => ok('nativo'))
    const list = chain(['exa', 'nativo'], { exa, nativo })
    expect(await list.search(query)).toMatchObject({ ok: true, motor: 'Nativo' })
    expect(await list.search(query)).toMatchObject({ ok: true, motor: 'Exa.ai' })
  })

  it('todos falham: { ok: false } sem lançar (o turno termina sem resultado)', async () => {
    const exa = engine(async () => {
      throw new Error('rede')
    })
    const nativo = engine(async () => fail('indisponivel'))
    expect(await chain(['nativo', 'exa'], { exa, nativo }).search(query)).toMatchObject({ ok: false })
    expect(await chain(['nativo'], { exa, nativo }).search(query)).toMatchObject({ ok: false, tipo: 'indisponivel' })
  })
})
