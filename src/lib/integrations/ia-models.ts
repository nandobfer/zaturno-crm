import type { IaServerHooks } from "@nandobfer/integracoes/ia/server"
import { AiFeatureSettings } from "@/lib/db/models/AiFeatureSettings"
import { AiPriceCatalog } from "@/lib/db/models/AiPriceCatalog"
import { AiSubscriptionDay } from "@/lib/db/models/AiSubscriptionDay"
import { AiUsageLog } from "@/lib/db/models/AiUsageLog"
import { FxRateDaily } from "@/lib/db/models/FxRateDaily"

type IaModels = NonNullable<IaServerHooks["models"]>

/**
 * Modelos de IA do CRM entregues ao módulo `/ia` da biblioteca (ZC-75, `configureIaServer({ models })`). As coleções
 * são as mesmas da biblioteca, mas os schemas do CRM têm campos próprios (ex.: `ai_usage_logs.companyId`, o custo de
 * tabela e a retenção de 180 dias): com os modelos do CRM, a biblioteca lê e grava pelo schema do CRM e nenhum campo
 * some. O consumo dos provedores (`ai_consumption_logs`), os favoritos e os provedores customizados ficam com os
 * modelos da biblioteca (coleções novas, sem modelo no CRM).
 */
export const ZATURNO_IA_MODELS: IaModels = {
    AiUsageLog: AiUsageLog as unknown as IaModels["AiUsageLog"],
    AiFeatureSetting: AiFeatureSettings as unknown as IaModels["AiFeatureSetting"],
    AiSubscriptionDay: AiSubscriptionDay as unknown as IaModels["AiSubscriptionDay"],
    AiPriceCatalog: AiPriceCatalog as unknown as IaModels["AiPriceCatalog"],
    FxRateDaily: FxRateDaily as unknown as IaModels["FxRateDaily"],
}
