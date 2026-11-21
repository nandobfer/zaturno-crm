import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../../helpers/mongo-memory'

const mocks = vi.hoisted(() => ({ numbers: null as unknown as ReturnType<typeof import('../../../helpers/mongo-memory').memoryCollection>, publish: vi.fn() }))

vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/features/whatsapp/realtime', () => ({ publishWhatsAppEvent: mocks.publish }))
vi.mock('@/lib/db/models/WhatsAppNumber', () => ({ get WhatsAppNumber() { return mocks.numbers } }))

import { accountChangeOf, applyAccountEvents } from '@/features/whatsapp/meta/account-events'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.numbers = memoryCollection([
    { _id: 'n1', companyId: 'A', wabaId: 'W1', displayPhoneNumber: '+55 41 4000-0000', situacao: 'conectada', qualidade: 'GREEN' },
    { _id: 'n2', companyId: 'B', wabaId: 'W1', displayPhoneNumber: '+55 41 4000-0000', situacao: 'conectada', qualidade: 'GREEN' },
    { _id: 'n3', companyId: 'C', wabaId: 'W1', displayPhoneNumber: '+55 41 5000-0000', situacao: 'conectada', qualidade: 'GREEN' },
    { _id: 'n4', companyId: 'D', wabaId: 'W2', displayPhoneNumber: '+55 41 4000-0000', situacao: 'conectada', qualidade: 'GREEN' },
  ])
})

describe('eventos de conta e de número da Meta', () => {
  it('restrição de envio deixa restritos todos os cadastros da WABA (e publica para cada empresa); restrição que não bloqueia é ignorada', async () => {
    expect(await applyAccountEvents([{ wabaId: 'W1', field: 'account_update', value: { event: 'ACCOUNT_RESTRICTION', restriction_info: [{ restriction_type: 'RESTRICTED_BIZ_INITIATED_MESSAGING' }] } }])).toBe(3)
    expect(mocks.numbers.docs.map((doc) => doc.situacao)).toEqual(['restrita', 'restrita', 'restrita', 'conectada'])
    expect(mocks.publish).toHaveBeenCalledTimes(3)
    expect(accountChangeOf({ wabaId: 'W1', field: 'account_update', value: { event: 'ACCOUNT_RESTRICTION', restriction_info: [{ restriction_type: 'OUTRA' }] } })).toBeNull()
  })

  it('qualidade e limite do número só nos cadastros com aquele número na WABA', async () => {
    await applyAccountEvents([{ wabaId: 'W1', field: 'phone_number_quality_update', value: { display_phone_number: '554140000000', event: 'FLAGGED', current_limit: 'TIER_10K' } }])
    expect(mocks.numbers.docs.map((doc) => [doc.qualidade, doc.limiteTier ?? null])).toEqual([['RED', 'TIER_10K'], ['RED', 'TIER_10K'], ['GREEN', null], ['GREEN', null]])
  })

  it('análise da conta: aprovada conecta, recusada restringe; evento desconhecido não muda nada', async () => {
    expect(accountChangeOf({ wabaId: 'W1', field: 'account_review_update', value: { decision: 'REJECTED' } })?.$set).toEqual({ situacao: 'restrita', situacaoMotivo: 'Análise da conta recusada pela Meta' })
    expect(accountChangeOf({ wabaId: 'W1', field: 'account_review_update', value: { decision: 'APPROVED' } })?.$set).toEqual({ situacao: 'conectada', situacaoMotivo: null })
    expect(await applyAccountEvents([{ wabaId: 'W1', field: 'business_capability_update', value: {} }])).toBe(0)
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
