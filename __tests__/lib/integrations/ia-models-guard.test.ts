import { describe, expect, it } from 'vitest'
// A biblioteca carrega PRIMEIRO de propósito: com o mesmo nome de modelo, o `models.X || model(...)` do CRM pegaria o dela.
import { iaModels } from '@nandobfer/integracoes/modules/integrations/ia/models/index'
import { ZATURNO_IA_MODELS } from '@/lib/integrations/ia-models'

/**
 * ZC-75: a biblioteca registra modelos com os MESMOS nomes e coleções do CRM, mas com outros schemas (o `AiUsageLog` dela
 * não tem `companyId` e guarda 90 dias). O módulo /ia precisa ler e gravar pelos modelos do CRM, seja qual for a ordem
 * de carga, sem perder a empresa nem o custo de tabela.
 */
describe('modelos de IA do CRM no módulo /ia', () => {
  it('o ai_usage_logs do CRM guarda a empresa e não é o modelo da biblioteca', () => {
    const lib = iaModels().AiUsageLog
    expect(ZATURNO_IA_MODELS.AiUsageLog!.schema.path('companyId')).toBeDefined()
    expect(ZATURNO_IA_MODELS.AiUsageLog!.schema.path('listCost')).toBeDefined()
    expect(ZATURNO_IA_MODELS.AiUsageLog!.collection.collectionName).toBe('ai_usage_logs')
    expect(ZATURNO_IA_MODELS.AiUsageLog).not.toBe(lib)
  })

  it('entrega os cinco modelos com as coleções do CRM', () => {
    expect(Object.keys(ZATURNO_IA_MODELS).sort()).toEqual(['AiFeatureSetting', 'AiPriceCatalog', 'AiSubscriptionDay', 'AiUsageLog', 'FxRateDaily'])
    expect(ZATURNO_IA_MODELS.AiFeatureSetting!.collection.collectionName).toBe('ai_feature_settings')
  })
})
