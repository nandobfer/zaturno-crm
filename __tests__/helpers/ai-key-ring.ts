import { randomBytes } from 'crypto'
import { vi } from 'vitest'
import { resetAiKeyRotation } from '@/lib/ai/api-keys'
import { encryptSecret } from '@/lib/crypto/secretBox'
import { loadStoredIntegration } from '@/lib/integrations/store'

export interface TestKey {
  id: string
  name: string
  secret: string
  /** Fora de uso (cadastrada, mas fora do rodízio). */
  inactive?: boolean
}

/**
 * Chaveiro de um provedor de IA nos testes: grava as chaves (cifradas) no mock global do store
 * (`__tests__/setup.ts`) e zera o rodízio. Sem chaves, o store volta vazio (vale o `.env`).
 */
export function mockAiKeyRing(integrationId: string, keys: readonly TestKey[]): void {
  process.env.INTEGRATIONS_ENCRYPTION_KEY ??= randomBytes(32).toString('base64')
  resetAiKeyRotation()
  if (keys.length === 0) {
    vi.mocked(loadStoredIntegration).mockResolvedValue(null)
    return
  }
  vi.mocked(loadStoredIntegration).mockImplementation(async (id: string) =>
    id === integrationId
      ? {
          integrationId,
          environment: 'externo',
          debugMode: false,
          publicValues: {},
          secretValues: {},
          apiKeys: keys.map((key, index) => ({ id: key.id, name: key.name, secret: encryptSecret(key.secret), createdAt: new Date(2026, 0, index + 1), updatedAt: new Date(2026, 0, index + 1) })),
          selectedApiKeyIds: keys.filter((key) => !key.inactive).map((key) => key.id),
        }
      : null,
  )
}
