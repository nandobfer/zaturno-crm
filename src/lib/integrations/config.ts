import { createHash } from "crypto"
import { logger } from "@/lib/logger"
import { decryptSecret, isEncryptedSecret } from "@/lib/crypto/secretBox"
import {
    DEFAULT_CRON_JOBS,
    getIntegrationDef,
    isPublicFieldVisible,
    type CronJobConfig,
    type IntegrationDef,
    type IntegrationEnvironment,
    type IntegrationId,
    type PublicFieldDef,
    type PublicFieldValue,
    type ServicePerfilNoBalao,
    type MetaInboundMediaMode,
    type PaymentsGatewayChoice,
    type PaymentsModeChoice,
    type SecretFieldDef,
} from "./catalog"
import { vercelProductionUrl } from "./runtime"
import { loadStoredIntegration, type StoredApiKey, type StoredIntegration } from "./store"

/**
 * Resolvedor de configuração das integrações — SOMENTE servidor.
 *
 * Precedência por campo: valor no banco → variável de ambiente legada → default do código.
 * Segredos: valor criptografado no banco (descriptografado aqui) → `.env`. Um segredo
 * limpo explicitamente (`null` no banco) NÃO cai no `.env`: limpar significa desligar.
 */

export interface IntegrationConfigMap {
    auth: { clientId?: string; sessionMaxAgeDays: number; sessionUpdateAgeDays: number; clientSecret?: string }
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
    ai: Record<string, never>
    ai_gemini: { apiKey?: string }
    ai_openai: { baseUrl?: string; apiKey?: string }
    ai_anthropic: { apiKey?: string }
    ai_opencode_go: { apiKey?: string }
    ai_deepseek: { offPeakHolidays?: string; apiKey?: string }
    ai_command_code: { apiKey?: string }
    ai_vercel_gateway: { apiKey?: string }
    ai_jev: { apiKey?: string }
    atendimento: { perfilNoBalao: ServicePerfilNoBalao }
    meta: { graphApiVersion: string; inboundMediaMode: MetaInboundMediaMode; zaturnoAppId?: string; webhookVerifyToken?: string; zaturnoAppSecret?: string }
    evolution: { serverUrl?: string; webhookBaseUrl?: string; apiKey?: string }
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

export type SecretSource = "db" | "env" | "none"

export interface ResolvedIntegration<Id extends IntegrationId = IntegrationId> {
    id: Id
    environment: IntegrationEnvironment
    debugMode: boolean
    /** Documentação Swagger (OpenAPI 3.x) cadastrada; sem fallback do `.env`. */
    swaggerUrl?: string
    values: IntegrationConfigMap[Id]
    /** Hash dos valores efetivos. Singletons se reconstroem quando ele muda. */
    version: string
    /** De onde veio cada segredo — a tela mostra sem nunca devolver o valor. */
    secretSources: Record<string, SecretSource>
    /** Segredos que existem no banco mas não puderam ser descriptografados. */
    secretErrors: string[]
    stored: boolean
    /** Chaves em uso do chaveiro (integrações com campo `keyRing`), na ordem do rodízio; vazio sem chaveiro ou sem chave em uso. */
    selectedApiKeyIds: string[]
}

function readEnv(names: readonly string[] | undefined): string | undefined {
    for (const name of names ?? []) {
        const value = process.env[name]?.trim()
        if (value) return value
    }
    return undefined
}

function envFlag(names: readonly string[] | undefined): boolean {
    const value = readEnv(names)?.toLowerCase()
    return value === "true" || value === "1"
}

export function coercePublicValue(field: PublicFieldDef, raw: unknown): PublicFieldValue | undefined {
    if (raw === undefined || raw === null) return undefined
    switch (field.kind) {
        case "number": {
            const n = typeof raw === "number" ? raw : Number(String(raw).trim())
            return Number.isFinite(n) ? n : undefined
        }
        case "boolean":
            if (typeof raw === "boolean") return raw
            return ["true", "1"].includes(String(raw).trim().toLowerCase())
        case "cron-jobs":
            return Array.isArray(raw) ? (raw as CronJobConfig[]) : undefined
        default: {
            const s = String(raw).trim()
            return s === "" ? undefined : s
        }
    }
}

/**
 * Rotinas internas são do código (não se criam nem se removem na tela, só se ligam/desligam):
 * as que faltam na lista salva entram com o padrão, para uma rotina nova aparecer também em quem
 * já salvou os Crons; as internas salvas que o código não tem mais (rotina removida) saem da lista.
 */
export function withBuiltInJobs(jobs: unknown): CronJobConfig[] {
    if (!Array.isArray(jobs)) return DEFAULT_CRON_JOBS
    const saved = (jobs as CronJobConfig[]).filter((item) => item.kind !== "internal" || DEFAULT_CRON_JOBS.some((job) => job.id === item.id))
    const missing = DEFAULT_CRON_JOBS.filter((job) => job.kind === "internal" && !saved.some((item) => item.id === job.id))
    return missing.length ? [...saved, ...missing] : saved
}

/** Valor efetivo de um campo público, com a precedência banco → env → default. */
export function resolvePublicField(field: PublicFieldDef, stored: StoredIntegration | null): PublicFieldValue | undefined {
    if (stored && Object.prototype.hasOwnProperty.call(stored.publicValues ?? {}, field.key)) {
        const fromDb = coercePublicValue(field, stored.publicValues[field.key])
        // Campo salvo vazio: respeita o vazio, exceto quando há default (ex.: URL da API).
        return fromDb ?? (field.defaultValue as PublicFieldValue | undefined)
    }
    const fromEnv = coercePublicValue(field, readEnv(field.env))
    if (fromEnv !== undefined) return fromEnv
    return field.defaultValue
}

function resolveSecret(
    key: string,
    env: readonly string[] | undefined,
    stored: StoredIntegration | null,
    integrationId: string,
    errors: string[],
): { value?: string; source: SecretSource } {
    const secretValues = stored?.secretValues ?? {}
    if (stored && Object.prototype.hasOwnProperty.call(secretValues, key)) {
        const box = secretValues[key]
        if (box === null) return { source: "none" }
        if (isEncryptedSecret(box)) {
            try {
                return { value: decryptSecret(box), source: "db" }
            } catch (error) {
                errors.push(key)
                logger.error(
                    { integrationId, key, err: error instanceof Error ? error.message : error },
                    "[integrations] Falha ao descriptografar segredo; usando fallback do .env",
                )
            }
        }
    }
    const fromEnv = readEnv(env)
    return fromEnv ? { value: fromEnv, source: "env" } : { source: "none" }
}

/**
 * Chaves em uso do chaveiro (rodízio), na ordem de cadastro (`createdAt`, depois `id`). Ids que não
 * existem mais ficam de fora; sem `selectedApiKeyIds`, nenhuma chave está em uso (o `activeApiKeyId`
 * antigo não é reserva: a migração `ai-provider-selected-api-keys` o converte no boot).
 */
export function selectedApiKeysOf(stored: Pick<StoredIntegration, "apiKeys" | "selectedApiKeyIds"> | null): StoredApiKey[] {
    const ids = new Set(stored?.selectedApiKeyIds ?? [])
    if (ids.size === 0) return []
    return (stored?.apiKeys ?? []).filter((item) => ids.has(item.id)).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id.localeCompare(b.id))
}

/**
 * Segredo do chaveiro: o valor é o da primeira chave **em uso** que decifra (as demais entram no
 * rodízio de `src/lib/ai/api-keys.ts`). Chaveiro vazio (nenhuma chave cadastrada) cai no `.env`
 * legado; com chaves cadastradas mas nenhuma em uso (ou ilegível), o provedor fica sem chave — o
 * `.env` não substitui uma escolha feita no chaveiro. O `secretValues[key]` antigo é ignorado (fica
 * como cópia da migração `ai-provider-api-keys`).
 */
function resolveKeyRingSecret(key: string, env: readonly string[] | undefined, stored: StoredIntegration | null, integrationId: string, errors: string[]): { value?: string; source: SecretSource } {
    if (!stored?.apiKeys?.length) {
        const fromEnv = readEnv(env)
        return fromEnv ? { value: fromEnv, source: "env" } : { source: "none" }
    }
    const selected = selectedApiKeysOf(stored)
    if (selected.length === 0) return { source: "none" }
    for (const item of selected) {
        if (!isEncryptedSecret(item.secret)) continue
        try {
            const value = decryptSecret(item.secret)
            if (value.trim()) return { value, source: "db" }
        } catch (error) {
            logger.error({ integrationId, key, keyId: item.id, err: error instanceof Error ? error.message : error }, "[integrations] Falha ao descriptografar uma chave em uso do chaveiro")
        }
    }
    errors.push(key)
    return { source: "none" }
}

export function buildResolvedIntegration<Id extends IntegrationId>(
    def: IntegrationDef,
    stored: StoredIntegration | null,
): ResolvedIntegration<Id> {
    const values: Record<string, unknown> = {}
    for (const field of def.publicFields) values[field.key] = resolvePublicField(field, stored)

    const secretSources: Record<string, SecretSource> = {}
    const secretErrors: string[] = []
    for (const field of def.secretFields) {
        const { value, source } = field.keyRing ? resolveKeyRingSecret(field.key, field.env, stored, def.id, secretErrors) : resolveSecret(field.key, field.env, stored, def.id, secretErrors)
        values[field.key] = value
        secretSources[field.key] = source
    }

    if (def.id === "crons") values.jobs = withBuiltInJobs(values.jobs)

    const environment = stored?.environment ?? def.defaultEnvironment
    const debugMode = stored ? stored.debugMode === true : envFlag(def.debugEnv)
    const hasKeyRing = def.secretFields.some((field) => field.keyRing)
    const selectedApiKeyIds = hasKeyRing && secretSources[def.secretFields.find((field) => field.keyRing)!.key] === "db" ? selectedApiKeysOf(stored).map((item) => item.id) : []
    const version = createHash("sha1")
        .update(JSON.stringify([environment, debugMode, values, selectedApiKeyIds]))
        .digest("hex")
        .slice(0, 12)

    return {
        id: def.id as Id,
        environment,
        debugMode,
        swaggerUrl: stored?.swaggerUrl?.trim() || undefined,
        values: values as unknown as IntegrationConfigMap[Id],
        version,
        secretSources,
        secretErrors,
        stored: stored !== null,
        selectedApiKeyIds,
    }
}

/**
 * Todos os campos obrigatórios preenchidos (públicos visíveis e segredos legíveis)?
 * Não diz se a conexão funciona — isso é o status do teste.
 */
export function isIntegrationConfigured(
    def: IntegrationDef,
    resolved: Pick<ResolvedIntegration, "values" | "secretSources" | "secretErrors">,
): boolean {
    const values = resolved.values as unknown as Record<string, unknown>
    const publicOk = def.publicFields.every((field) => {
        if (!field.required || !isPublicFieldVisible(field, def.publicFields, values)) return true
        const value = values[field.key]
        return value !== undefined && value !== null && String(value).trim() !== ""
    })
    const secretsOk = def.secretFields.every(
        (field) =>
            !isSecretRequired(field, def.publicFields, values) ||
            (resolved.secretSources[field.key] !== "none" && !resolved.secretErrors.includes(field.key)),
    )
    return publicOk && secretsOk
}

/** Segredo obrigatório sempre (`required`) ou só quando a condição `requiredWhen` vale com os valores informados. */
export function isSecretRequired(field: SecretFieldDef, publicFields: readonly PublicFieldDef[], values: Record<string, unknown>): boolean {
    if (field.required) return true
    if (!field.requiredWhen) return false
    const controller = publicFields.find((item) => item.key === field.requiredWhen!.field)
    const raw = values[field.requiredWhen.field]
    const current = raw !== undefined && raw !== null && raw !== "" ? String(raw) : controller?.defaultValue === undefined ? "" : String(controller.defaultValue)
    return current === field.requiredWhen.equals
}

async function safeLoad(id: IntegrationId): Promise<StoredIntegration | null> {
    try {
        return await loadStoredIntegration(id)
    } catch (error) {
        // Banco indisponível não pode derrubar a integração: o .env continua valendo.
        logger.warn(
            { integrationId: id, err: error instanceof Error ? error.message : error },
            "[integrations] Configuração do banco indisponível; usando .env",
        )
        return null
    }
}

export async function getIntegration<Id extends IntegrationId>(id: Id): Promise<ResolvedIntegration<Id>> {
    const def = getIntegrationDef(id)
    const resolved = buildResolvedIntegration<Id>(def, await safeLoad(id))
    const managed = await managedSwaggerUrl(def)
    return managed ? { ...resolved, swaggerUrl: managed } : resolved
}

/**
 * Documentação servida pela própria aplicação (`managedSwaggerPath`): URL interna +
 * caminho. Sobrepõe qualquer valor salvo; `undefined` para as demais integrações.
 */
export async function managedSwaggerUrl(def: IntegrationDef): Promise<string | undefined> {
    if (!def.managedSwaggerPath) return undefined
    return `${await getInternalBaseUrl()}${def.managedSwaggerPath}`
}

export async function getIntegrationConfig<Id extends IntegrationId>(id: Id): Promise<IntegrationConfigMap[Id]> {
    return (await getIntegration(id)).values
}

/**
 * URL padrão para o servidor chamar a si mesmo. Na Vercel não há `127.0.0.1:PORT`: usa o
 * domínio de produção (`VERCEL_PROJECT_PRODUCTION_URL`). Fora dela, a porta do processo
 * (Docker define `PORT`).
 */
export function defaultInternalBaseUrl(): string {
    return vercelProductionUrl() ?? `http://127.0.0.1:${process.env.PORT?.trim() || "3000"}`
}

/** URL para o servidor chamar a si mesmo (crons e teste da API do CRM). */
export async function getInternalBaseUrl(): Promise<string> {
    const { internalBaseUrl } = await getIntegrationConfig("crons")
    return (internalBaseUrl?.trim() || defaultInternalBaseUrl()).replace(/\/+$/, "")
}
