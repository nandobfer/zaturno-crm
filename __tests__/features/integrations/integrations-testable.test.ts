import { describe, expect, it } from 'vitest'

/**
 * Lib v0.19.0 (ZC-82): integração sem teste de conexão aparece como "Sem teste de conexão" (`untested`) e sai da
 * verificação periódica. No CRM, toda integração tem teste (`INTEGRATION_TESTERS`, os testes dos módulos e o do hub
 * "Agentes"): nenhuma deve virar "Sem teste" por esquecimento de um adaptador.
 */

describe('teste de conexão das integrações do CRM', () => {
  it('toda integração do catálogo tem adaptador de servidor com teste', async () => {
    const { createTestRuntime } = await import('@nandobfer/integracoes/testing')
    const { isIntegrationTestable } = await import('@nandobfer/integracoes/server')
    const { INTEGRATIONS } = await import('@/lib/integrations/catalog')
    const { CRM_SERVER_ADAPTERS } = await import('@/features/integrations/registry/server')
    createTestRuntime({ integrations: INTEGRATIONS as never, adapters: [...CRM_SERVER_ADAPTERS] })
    const untested = INTEGRATIONS.filter((def) => !isIntegrationTestable(def as never)).map((def) => def.id)
    expect(untested).toEqual([])
  }, 60_000)

  it('provedores customizados de IA (por tipo) também têm teste', async () => {
    const { CRM_KIND_ADAPTERS } = await import('@/features/integrations/registry/server')
    expect(CRM_KIND_ADAPTERS.length).toBeGreaterThan(0)
    expect(CRM_KIND_ADAPTERS.every((adapter) => typeof adapter.tester === 'function')).toBe(true)
  }, 60_000)
})
