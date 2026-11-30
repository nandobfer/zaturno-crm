import { vi } from 'vitest'
import { createTestRuntime } from '@nandobfer/integracoes/testing'
import type { IntegrationServerAdapter } from '@nandobfer/integracoes/server'

/**
 * Central `@nandobfer/integracoes` em memória para os testes dos módulos da biblioteca usados pelo CRM (ZC-71): os
 * adaptadores com as injeções do CRM, a auditoria e o tempo real desviados para os mocks do teste e, por integração,
 * os valores lidos a cada chamada (sem cache), como se estivessem gravados em `integration_configs`. O arquivo de teste
 * troca a central do CRM: `vi.mock('@/lib/integrations/runtime', () => ({}))`.
 */
export async function startModuleRuntime(options: {
  adapters: readonly IntegrationServerAdapter[]
  values?: Record<string, () => Record<string, string | undefined>>
  audit?: (entry: unknown) => unknown
  trigger?: (channels: string[], event: string, payload: unknown) => unknown
  logger?: { info(obj: unknown, msg?: string): void; warn(obj: unknown, msg?: string): void; error(obj: unknown, msg?: string): void }
}) {
  const [{ createTestRuntime }, { INTEGRATIONS }] = await Promise.all([import('@nandobfer/integracoes/testing'), import('@/lib/integrations/catalog')])
  const runtime = createTestRuntime({
    integrations: INTEGRATIONS as never,
    adapters: options.adapters,
    overrides: {
      configCacheTtlMs: 0,
      ...(options.logger ? { logger: options.logger } : {}),
      ...(options.audit ? { audit: async (entry: unknown) => void options.audit!(entry) } : {}),
      ...(options.trigger ? { realtime: { trigger: async (channels: string | string[], event: string, payload: unknown) => void options.trigger!(Array.isArray(channels) ? channels : [channels], event, payload) } } : {}),
    } as never,
  })
  const box = runtime.deps.secretBox
  runtime.persistence.configs.list = async () =>
    Object.entries(options.values ?? {}).map(([integrationId, read]) => {
      const def = INTEGRATIONS.find((item) => item.id === integrationId)!
      const secretKeys = new Set(def.secretFields.map((field) => field.key))
      const publicValues: Record<string, string> = {}
      const secretValues: Record<string, ReturnType<typeof box.encrypt> | null> = {}
      for (const [key, value] of Object.entries(read())) {
        if (value === undefined) continue
        if (secretKeys.has(key)) secretValues[key] = box.encrypt(value)
        else publicValues[key] = value
      }
      return { integrationId, publicValues, secretValues }
    })
  return runtime
}

/**
 * Central mínima e síncrona para os testes dos serviços que vêm de módulos da biblioteca (Planos, Landing Page, Guias;
 * ZC-76): a auditoria e o tempo real do módulo passam pela central, aqui trocados por dublês observáveis.
 */
export function moduleTestRuntime(options: { warn?: (obj: unknown, msg?: string) => void } = {}) {
  const audit = vi.fn(async (_entry: { userId: string; entidade: string; entidadeId: string; acao: string; antes?: unknown; depois?: unknown }) => undefined)
  const trigger = vi.fn(async (_channel: string, _event: string, _data: unknown) => undefined)
  createTestRuntime({ integrations: [], overrides: { audit, realtime: { trigger, isConfigured: () => true }, logger: { info: vi.fn(), warn: options.warn ?? vi.fn(), error: vi.fn(), debug: vi.fn() } } as never })
  return { audit, trigger }
}
