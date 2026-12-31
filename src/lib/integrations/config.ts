import type { ResolvedIntegration as LibResolvedIntegration } from "@nandobfer/integracoes/server"
import {
    type CronJobConfig,
    type IntegrationId,
    type ServicePerfilNoBalao,
    type MetaInboundMediaMode,
    type PaymentsGatewayChoice,
    type PaymentsModeChoice,
} from "./catalog"
import { vercelProductionUrl } from "./platform"

/**
 * Configuração das integrações — SOMENTE servidor. Fachada sobre a central `@nandobfer/integracoes`
 * (`src/lib/integrations/runtime.ts`), com os valores tipados pelo mapa do CRM.
 *
 * Precedência por campo: valor no banco → variável de ambiente legada → padrão do código. Segredos: valor cifrado no
 * banco (decifrado pela central) → `.env`. Um segredo limpo explicitamente (`null` no banco) NÃO cai no `.env`: limpar
 * significa desligar. O chaveiro dos provedores de IA (módulo `/ia`, ZC-75) usa a chave principal e as em uso, sem
 * `.env`: as chaves que estavam só no ambiente foram levadas ao chaveiro pela migração `ai-env-keys-to-key-ring`.
 */

export type IntegrationConfigMap = {
    auth: {
        emailPasswordEnabled: boolean
        googleEnabled: boolean
        clientId?: string
        sessionMaxAgeDays: number
        sessionUpdateAgeDays: number
        clientSecret?: string
    }
    perfix: Record<string, never>
    pusher: {
        /** `cluster` (Pusher na nuvem) ou `host` (servidor próprio, ex.: Soketi). */
        mode: string
        appId?: string
        key?: string
        cluster: string
        url?: string
        clientKey?: string
        clientCluster?: string
        clientUrl?: string
        secret?: string
    }
    smtp: { host?: string; port: number; user?: string; from?: string; password?: string }
    storage_s3: {
        endpoint?: string
        publicEndpoint?: string
        region: string
        bucket: string
        signedUrlExpiresSeconds: number
        accessKey?: string
        secretKey?: string
    }
    crm_api: Record<string, never>
    crons: { schedulerEnabled: boolean; internalBaseUrl?: string; jobs: CronJobConfig[]; cronSecret?: string }
    cep: { url?: string }
    exa: { apiKey?: string }
    ai_providers: Record<string, never>
    ai: Record<string, never>
    ai_opencode: { baseUrl?: string; directory?: string; password?: string }
    ai_gemini: { apiKey?: string }
    ai_openai: { apiKey?: string }
    ai_anthropic: { apiKey?: string }
    ai_opencode_go: { apiKey?: string }
    ai_deepseek: { offPeakHolidays?: string; apiKey?: string }
    ai_command_code: { apiKey?: string }
    ai_vercel_gateway: { apiKey?: string }
    ai_jev: { apiKey?: string }
    atendimento: { perfilNoBalao: ServicePerfilNoBalao }
    meta: {
        graphApiVersion: string
        inboundMediaMode: MetaInboundMediaMode
        zaturnoAppId?: string
        sdkVersion: string
        embeddedSignupConfigId?: string
        leadAdsConfigId?: string
        webhookVerifyToken?: string
        zaturnoAppSecret?: string
        leadAdsVerifyToken?: string
    }
    evolution: { serverUrl?: string; webhookBaseUrl?: string; apiKey?: string }
    marketing: { googleAdsClientId?: string; googleAdsClientSecret?: string }
    engramind: { baseUrl?: string; publicAppUrl?: string; appToken?: string; webhookSecret?: string; agentToken?: string; assistantAgentToken?: string; garimpeiroAgentToken?: string }
    tema: Record<string, never>
    planos: Record<string, never>
    termos: Record<string, never>
    landing: Record<string, never>
    guides: { janelaLargura: number; janelaAltura: number }
    pagamentos: {
        gateway: PaymentsGatewayChoice
        modo: PaymentsModeChoice
        apiKeyTeste?: string
        apiKeyProducao?: string
        webhookSecretTeste?: string
        webhookSecretAnteriorTeste?: string
        webhookSecretProducao?: string
        webhookSecretAnteriorProducao?: string
    }
    fx_ptax: { baseUrl: string }
    models_dev: { apiUrl: string }
}

export type { SecretSource } from "@nandobfer/integracoes"

/** Chaves em uso de um chaveiro com principal (provedores de IA), na ordem de cadastro. */
export { selectedApiKeysOf } from "@nandobfer/integracoes/server"

export type ResolvedIntegration<Id extends IntegrationId = IntegrationId> = LibResolvedIntegration<IntegrationConfigMap[Id]> & { id: Id }

/** Central do servidor, criada uma vez por processo no primeiro uso (o import é tardio para não criar ciclos). */
async function central() {
    return (await import("./runtime")).integrations
}

/** Configuração resolvida (banco → ambiente → padrão), com a origem de cada segredo e a versão dos valores. */
export async function getIntegration<Id extends IntegrationId>(id: Id): Promise<ResolvedIntegration<Id>> {
    return (await (await central()).getIntegration(id)) as ResolvedIntegration<Id>
}

/** Só os valores resolvidos. */
export async function getIntegrationConfig<Id extends IntegrationId>(id: Id): Promise<IntegrationConfigMap[Id]> {
    return (await getIntegration(id)).values
}

/**
 * URL padrão para o servidor chamar a si mesmo. Na Vercel não há `127.0.0.1:PORT`: usa o domínio de produção
 * (`VERCEL_PROJECT_PRODUCTION_URL`). Fora dela, a porta do processo (Docker define `PORT`).
 */
export function defaultInternalBaseUrl(): string {
    return vercelProductionUrl() ?? `http://127.0.0.1:${process.env.PORT?.trim() || "3000"}`
}

/** URL para o servidor chamar a si mesmo (crons e teste da API do CRM). */
export async function getInternalBaseUrl(): Promise<string> {
    const { internalBaseUrl } = await getIntegrationConfig("crons")
    return (internalBaseUrl?.trim() || defaultInternalBaseUrl()).replace(/\/+$/, "")
}
