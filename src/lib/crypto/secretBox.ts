import { createSecretBox, type EncryptedSecret } from "@nandobfer/integracoes/server"

/**
 * Cofre dos segredos do CRM (AES-256-GCM com `INTEGRATIONS_ENCRYPTION_KEY`): o mesmo da central
 * `@nandobfer/integracoes`, com o mesmo formato `{ v, iv, tag, ct }` e as mesmas classes de erro. A chave aceita base64
 * de 32 bytes, hex de 64 caracteres ou qualquer texto (derivado por SHA-256). Só servidor.
 */

export { isEncryptedSecret, SECRET_BOX_VERSION, SecretBoxDecryptError, SecretBoxKeyError, type EncryptedSecret } from "@nandobfer/integracoes/server"

/** Cofre lido a cada uso (a chave pode mudar no ambiente dos testes). */
export const secretBox = createSecretBox()

export function isSecretBoxConfigured(): boolean {
    return secretBox.isConfigured()
}

/** Impressão digital curta da chave, para diagnosticar divergência entre instâncias sem expô-la. */
export function secretBoxKeyFingerprint(): string | null {
    return secretBox.fingerprint()
}

/**
 * Subchave derivada da chave das integrações para outro uso (ex.: assinar tokens HMAC), sem expor a
 * chave original. `null` quando `INTEGRATIONS_ENCRYPTION_KEY` não está definida.
 */
export function deriveSubkey(purpose: string): Buffer | null {
    return secretBox.deriveSubkey(purpose)
}

export function encryptSecret(plain: string): EncryptedSecret {
    return secretBox.encrypt(plain)
}

export function decryptSecret(box: EncryptedSecret): string {
    return secretBox.decrypt(box)
}
