import { describe, expect, it, vi } from 'vitest'
import { loadStoredIntegration, loadStoredIntegrations } from '@/lib/integrations/store'
import { listStoredConfigs } from '@/lib/integrations/runtime'

const doc = (integrationId: string, extra: Record<string, unknown> = {}) => ({ integrationId, publicValues: {}, secretValues: {}, ...extra }) as never

/**
 * ZC-75 (revisão, F1): a central lê as configurações por `persistence.configs.list()`. Os provedores de IA customizados
 * (`ai_custom_<slug>`) n\u00e3o est\u00e3o no cat\u00e1logo est\u00e1tico; sem entrar na lista, o chaveiro deles some da leitura depois
 * de invalidar o cache e a gera\u00e7\u00e3o sai sem a chave salva.
 */
describe('configurações lidas pela central', () => {
  it('inclui as filhas dinâmicas (provedores customizados) junto das do catálogo, sem duplicar', async () => {
    const custom = doc('ai_custom_meu-llm', { apiKeys: [{ id: 'key_aaaaaaaaaaaaaaaaaa' }], activeApiKeyId: 'key_aaaaaaaaaaaaaaaaaa' })
    vi.mocked(loadStoredIntegration).mockImplementation(async (id: string) => (id === 'smtp' ? doc('smtp') : null))
    vi.mocked(loadStoredIntegrations).mockResolvedValue(new Map([['smtp', doc('smtp')], ['ai_custom_meu-llm', custom], ['lixo_antigo', doc('lixo_antigo')]]))
    const ids = (await listStoredConfigs()).map((item) => item.integrationId)
    expect(ids).toEqual(['smtp', 'ai_custom_meu-llm'])
  })
})
