import { randomBytes } from "crypto"
import { INTEGRATIONS, type IntegrationId } from "./catalog"

/**
 * Chaveiro de chaves de API nomeadas: várias chaves por integração, várias em uso (rodízio). Vale para os
 * provedores de IA por API key (Google, OpenAI, Anthropic, OpenCode Go, DeepSeek e JEV).
 */

/** Integrações com um campo de chaveiro (`keyRing`). */
export const KEY_RING_INTEGRATION_IDS: readonly IntegrationId[] = INTEGRATIONS.filter((def) => def.secretFields.some((field) => field.keyRing)).map((def) => def.id)

export function isKeyRingIntegration(id: string): boolean {
    return (KEY_RING_INTEGRATION_IDS as readonly string[]).includes(id)
}

/** Id de uma chave do chaveiro (opaco, seguro em URL): `key_` + 18 hexadecimais. */
export const newApiKeyId = () => `key_${randomBytes(9).toString("hex")}`
