import type { EngramindServerOptions } from "@nandobfer/integracoes/engramind/server"
import { ENGRAMIND_AGENT_TOKEN_FIELDS } from "@/lib/integrations/catalog"
import { ENGRAMIND_APP, ENGRAMIND_USER_AGENT, GLOBAL_CHANNEL } from "../constants"
import { canReadAppUniverse, labelsForChannels } from "./app-universe"
import { engramindBootstrapSteps, engramindStateStore } from "./bootstrap"
import { writeEngramindSecrets } from "./client"
import { memoryContextHealth } from "./memory-context"
import { discardPendingWrite, flushPendingWrites, pendingWritesSummary } from "./pending-writes"
import { ENGRAMIND_AUDIT_ENTITY } from "./shared"

/**
 * Injeções do CRM no módulo `@nandobfer/integracoes/engramind` (ZC-71): o app `zaturno` e a identidade, o estado em
 * `engramind_state`, os passos da configuração automática (os três agentes e as redes), as pendências
 * (`engramind_pending_writes`), a saúde do contexto lido no atendimento, quem lê a rede do app (aba Memórias) e os
 * nomes legíveis dos canais.
 */

/** Motivo da recusa da aba Memórias (a tela mostra o estado, nunca uma lista parcial). */
export const MEMORIES_FORBIDDEN_MESSAGE = "Ver a rede de memórias exige visualizar a integração de Inteligência artificial e acesso a todas as empresas."

export const ENGRAMIND_MODULE_OPTIONS: EngramindServerOptions = {
    app: ENGRAMIND_APP,
    userAgent: ENGRAMIND_USER_AGENT,
    state: engramindStateStore,
    bootstrapSteps: engramindBootstrapSteps,
    pendingWrites: { flush: flushPendingWrites, discard: discardPendingWrite, summary: pendingWritesSummary },
    memoryContext: memoryContextHealth,
    agentTokenKeys: ENGRAMIND_AGENT_TOKEN_FIELDS.map((field) => field.key),
    primaryAgent: { tokenKey: "agentToken", label: "Token do Agente Atendente", contextChannel: GLOBAL_CHANNEL },
    async canReadAppUniverse() {
        const { getAuthContext } = await import("@/lib/auth/server")
        return canReadAppUniverse(await getAuthContext())
    },
    forbiddenMessage: MEMORIES_FORBIDDEN_MESSAGE,
    labelsFor: labelsForChannels,
    writeManagedSecrets: writeEngramindSecrets,
    publicUrlFallback: () => process.env.NEXT_PUBLIC_APP_URL,
    auditEntity: ENGRAMIND_AUDIT_ENTITY,
}
