import { describe, expect, it } from 'vitest'
import { messagingLimitLabel, readMessagingLimit } from '@/features/campaigns/utils/messaging-tier'

const part = (data?: Record<string, unknown>) => (data ? { available: true, data } : { available: false })
const meta = (phone?: Record<string, unknown>, waba?: Record<string, unknown>) => ({ phoneNumber: part(phone), businessAccount: part(waba) })

describe('readMessagingLimit — campo atual, campo antigo e WABA, nessa ordem', () => {
  it('número só com o campo novo', () => {
    expect(readMessagingLimit(meta({ whatsapp_business_manager_messaging_limit: 'TIER_2K' }))).toEqual({ tier: 'TIER_2K', limite: 2000, fonte: 'numero' })
  })

  it('número só com o campo antigo', () => {
    expect(readMessagingLimit(meta({ messaging_limit_tier: 'TIER_1K' }))).toEqual({ tier: 'TIER_1K', limite: 1000, fonte: 'numero_legado' })
  })

  it('os dois campos no número: vale o atual', () => {
    expect(readMessagingLimit(meta({ whatsapp_business_manager_messaging_limit: 'TIER_2K', messaging_limit_tier: 'TIER_250' }))?.limite).toBe(2000)
  })

  it('número sem tier e WABA com o campo atual → conta', () => {
    expect(readMessagingLimit(meta({ quality_rating: 'GREEN' }, { whatsapp_business_manager_messaging_limit: 'TIER_2K' }))).toEqual({ tier: 'TIER_2K', limite: 2000, fonte: 'conta' })
  })

  it('parte do número indisponível não impede a leitura pela WABA', () => {
    expect(readMessagingLimit(meta(undefined, { whatsapp_business_manager_messaging_limit: 'TIER_10K' }))?.fonte).toBe('conta')
  })

  it('valor desconhecido no campo atual cai para o antigo', () => {
    expect(readMessagingLimit(meta({ whatsapp_business_manager_messaging_limit: 'XYZ', messaging_limit_tier: 'TIER_250' }))?.fonte).toBe('numero_legado')
  })

  it('TIER_UNLIMITED → sem limite', () => {
    expect(readMessagingLimit(meta({ whatsapp_business_manager_messaging_limit: 'TIER_UNLIMITED' }))).toEqual({ tier: 'TIER_UNLIMITED', limite: null, fonte: 'numero' })
  })

  it('nenhuma fonte reconhecível → null (sem valor de reserva)', () => {
    expect(readMessagingLimit(meta({ quality_rating: 'GREEN' }, { name: 'Acme' }))).toBeNull()
    expect(readMessagingLimit(meta({ messaging_limit_tier: 'XYZ' }))).toBeNull()
    expect(readMessagingLimit(meta())).toBeNull()
  })
})

describe('messagingLimitLabel', () => {
  it('rótulo no vocabulário do plano', () => {
    expect(messagingLimitLabel(meta({ whatsapp_business_manager_messaging_limit: 'TIER_2K' }))).toBe('2.000 destinatários por 24 h')
    expect(messagingLimitLabel(meta({ messaging_limit_tier: 'TIER_250' }))).toBe('250 destinatários por 24 h')
    expect(messagingLimitLabel(meta({ whatsapp_business_manager_messaging_limit: 'TIER_UNLIMITED' }))).toBe('Sem limite')
  })

  it('valor desconhecido aparece cru; sem dado → null', () => {
    expect(messagingLimitLabel(meta({ whatsapp_business_manager_messaging_limit: 'NOVO_TIER' }))).toBe('NOVO_TIER')
    expect(messagingLimitLabel(meta({ quality_rating: 'GREEN' }))).toBeNull()
  })
})
