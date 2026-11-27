import { z } from "zod"
import { AI_PROVIDER_IDS, isAiProviderId, type AiProviderId } from "@/lib/ai/providers"
import type { AiKeyBilling } from "@/features/ai-billing/schemas"

/**
 * Chaves de API nomeadas dos provedores de IA (chaveiro) — módulo PURO (tela e API). Cada provedor
 * tem várias chaves e **várias em uso** (rodízio com troca em falha, ZC-53); o segredo nunca volta ao
 * navegador (o DTO não o carrega).
 */

/** Provedores com chaveiro: a própria lista padrão (todos usam API key), sem lista paralela. */
export const AI_API_KEY_PROVIDER_IDS = AI_PROVIDER_IDS
export type AiApiKeyProviderId = AiProviderId

export const isAiApiKeyProviderId = isAiProviderId

/**
 * Provedores com plano de cobrança na chave (ZC-63, portado do Opex OPE-203): os que geram texto, inclusive o Vercel
 * AI Gateway (créditos e BYOK). O JEV fica fora (sempre pago por uso).
 */
export const AI_BILLING_PROVIDER_IDS = ["gemini", "openai", "anthropic", "opencode-go", "deepseek", "command-code", "vercel-gateway"] as const satisfies readonly AiApiKeyProviderId[]

export function hasKeyBilling(provider: string): boolean {
    return (AI_BILLING_PROVIDER_IDS as readonly string[]).includes(provider)
}

/** Formato do id de uma chave (`newApiKeyId`): `key_` + 18 hexadecimais. */
export const API_KEY_ID_PATTERN = /^key_[a-f0-9]{18}$/

export const AI_API_KEY_NAME_MAX = 60
export const AI_API_KEY_SECRET_MAX = 4096

const name = z.string().trim().min(1, "Informe um nome para a chave").max(AI_API_KEY_NAME_MAX, `Use no máximo ${AI_API_KEY_NAME_MAX} caracteres`)
const secret = z.string().trim().min(1, "Cole o segredo da chave de API").max(AI_API_KEY_SECRET_MAX, "Segredo longo demais")

export const createAiApiKeySchema = z.object({ name, secret })
export type CreateAiApiKeyInput = z.infer<typeof createAiApiKeySchema>

/** Renomear em linha (mesmo nome do PATCH). */
export const renameAiApiKeySchema = z.object({ name })
export type RenameAiApiKeyInput = z.infer<typeof renameAiApiKeySchema>

/** "Substituir segredo" (só o segredo; mantém nome, id e o consumo agrupado). */
export const replaceAiApiKeySecretSchema = z.object({ secret })
export type ReplaceAiApiKeySecretInput = z.infer<typeof replaceAiApiKeySecretSchema>

/** PATCH de uma chave: renomear e/ou substituir o segredo (ao menos um). */
export const updateAiApiKeySchema = z
    .object({ name: name.optional(), secret: secret.optional() })
    .refine((input) => input.name !== undefined || input.secret !== undefined, { message: "Informe o nome ou o novo segredo" })
export type UpdateAiApiKeyInput = z.infer<typeof updateAiApiKeySchema>

/** Pôr ou tirar uma chave do rodízio (`PATCH .../keys/[keyId]/selection`). */
export const aiApiKeySelectionSchema = z.object({ selected: z.boolean({ error: "Informe se a chave fica em uso" }) })
export type AiApiKeySelectionInput = z.infer<typeof aiApiKeySelectionSchema>

export interface AiApiKeyDto {
    id: string
    name: string
    /** Em uso: entra no rodízio dos usos de IA. Várias podem estar em uso. */
    active: boolean
    createdAt: string
    updatedAt: string
    /** Plano de cobrança (ZC-63); sem plano salvo = pago por uso. */
    billing: AiKeyBilling
    /** Avisos do plano (créditos vencidos/esgotados, ociosidade, assinatura com valores diferentes na mesma conta). */
    billingNotices: string[]
}

/** Chaveiro de um provedor: as chaves e se a chave efetiva vem do `.env` (chaveiro vazio). */
export interface AiApiKeyRingDto {
    keys: AiApiKeyDto[]
    /** Nenhuma chave cadastrada e o provedor usa a chave do `.env` legado. */
    usingEnvKey: boolean
}

/** Evento Pusher (canal privado da integração do provedor) quando o chaveiro muda. Payload `{ provider }`. */
export const AI_PROVIDER_KEYS_UPDATED_EVENT = "ai-provider-keys-updated"
