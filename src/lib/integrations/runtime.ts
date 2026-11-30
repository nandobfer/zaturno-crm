import { after } from "next/server"
import { hostname } from "os"
import { ZATURNO_IA_MODELS } from "./ia-models"
import { configureIaServer } from "@nandobfer/integracoes/ia/server"
import { createIntegrationsServer, type IntegrationsLogger, type StoredIntegration } from "@nandobfer/integracoes/server"
import { secretBox } from "@/lib/crypto/secretBox"
import { dbConnect } from "@/lib/db"
import { recordAudit } from "@/lib/audit/record"
import type { AcaoAuditoria } from "@/lib/db/models/AuditLog"
import { logger } from "@/lib/logger"
import { pusher, isPusherServerConfigured } from "@/lib/pusher/server"
import { integrationChannel } from "@/lib/pusher/channel-names"
import type { IntegrationConfigMap } from "./config"
import { INTEGRATION_IDS } from "./catalog"
import * as store from "./store"
import { mongoosePersistence } from "@nandobfer/integracoes/mongoose"
import { authorizeIntegrationRequest, integrationPermissions } from "./authorize"
import { integrationsRegistry } from "@/features/integrations/registry/definitions"
import { CRM_SCHEDULER_TICK_HOOKS, CRM_SERVER_ADAPTERS } from "@/features/integrations/registry/server"

export { canOnIntegration, CRON_RUN_PERMISSION, permissionFor } from "./authorize"

/**
 * Central de integrações (`@nandobfer/integracoes`) no servidor do CRM — criada UMA vez por processo, no primeiro
 * import (o `instrumentation.ts` e a fachada `src/lib/integrations/config.ts` importam este módulo). Injeta os serviços
 * centrais do CRM: banco, cofre (`INTEGRATIONS_ENCRYPTION_KEY`), auditoria, Pino, Pusher e a autorização pelo Perfix.
 *
 * A autorização pelo Perfix fica em `./authorize.ts`.
 */

/**
 * Persistência da central: a do Mongoose da biblioteca, com as configurações lidas por `./store` (uma consulta só
 * para a lista; o cache de 30 s é o da central). Além das integrações do catálogo, entram as filhas criadas em tempo
 * de execução (provedores de IA customizados, `ai_custom_<slug>`; ZC-75): sem elas, o chaveiro de um customizado
 * sumiria da leitura depois de invalidar o cache.
 */
export const DYNAMIC_INTEGRATION_ID = /^ai_custom_/

export async function listStoredConfigs(): Promise<StoredIntegration[]> {
    const [fixed, all] = await Promise.all([
        Promise.all(
            INTEGRATION_IDS.map(async (id) => {
                const doc = await store.loadStoredIntegration(id)
                return doc ? ({ ...doc, integrationId: doc.integrationId ?? id } as StoredIntegration) : null
            }),
        ),
        store.loadStoredIntegrations(),
    ])
    const dynamic = [...all.values()].filter((doc) => DYNAMIC_INTEGRATION_ID.test(doc.integrationId))
    return [...fixed.filter((doc): doc is StoredIntegration => doc !== null), ...dynamic]
}

const base = mongoosePersistence()
const persistence = {
    ...base,
    configs: {
        ...base.configs,
        list: listStoredConfigs,
    },
}

const centralLogger: IntegrationsLogger = {
    info: (obj, msg) => logger.info(obj as object, msg),
    warn: (obj, msg) => logger.warn(obj as object, msg),
    error: (obj, msg) => logger.error(obj as object, msg),
    debug: (obj, msg) => logger.debug(obj as object, msg),
}

export const integrations = createIntegrationsServer<IntegrationConfigMap>({
    registry: integrationsRegistry,
    adapters: CRM_SERVER_ADAPTERS,
    persistence,
    // Nos testes (Vitest), a configuração vem de `./store` trocado por teste: sem cache entre leituras.
    configCacheTtlMs: process.env.VITEST ? 0 : undefined,
    connect: async () => {
        await dbConnect()
    },
    secretBox,
    // Auditoria global (integrações não são dado de empresa): o ator é o `authId` de quem salvou.
    audit: (entry) => recordAudit({ userId: entry.userId, authId: entry.userId, entidade: entry.entidade, entidadeId: entry.entidadeId, acao: entry.acao as AcaoAuditoria, antes: entry.antes, depois: entry.depois }),
    logger: centralLogger,
    realtime: {
        trigger: async (channel, event, data) => {
            await pusher.trigger(channel, event, data)
        },
        isConfigured: isPusherServerConfigured,
        // Eventos de app da biblioteca (só os do módulo `/ia`: chaves, consumo, JEV, favoritos, customizados, custos e
        // agentes; ZC-75). Canais GLOBAIS das duas integrações de IA, autorizados por `integrations.ai.view`, com o
        // payload mínimo da biblioteca (ids, nunca segredo).
        publishAppEvent: async (event, payload) => {
            await pusher.trigger([integrationChannel("ai_providers"), integrationChannel("ai")], event, payload)
        },
    },
    authorize: authorizeIntegrationRequest,
    permissions: integrationPermissions,
    port: process.env.PORT,
    schedulerTickHooks: CRM_SCHEDULER_TICK_HOOKS,
    afterResponse: (task) => after(task),
    instanceId: `${hostname()}#${process.env.NODE_APP_INSTANCE ?? process.pid}`,
})

/**
 * Módulo `/ia` (ZC-75): os modelos de IA do CRM no lugar dos da biblioteca (mesmas coleções; o `ai_usage_logs` do CRM
 * guarda a empresa e o custo de tabela) e onde cada provedor customizado é usado (confirmação da exclusão).
 */
configureIaServer({
    models: ZATURNO_IA_MODELS,
    customProviderUsages: async (providerId) => (await import("@/features/ai/server/custom-provider-usages")).customProviderUsages(providerId),
})

export type { IntegrationConfigMap }
