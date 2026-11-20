import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ branchFind: vi.fn(), publish: vi.fn(), warn: vi.fn() }))

vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => ({ select: () => ({ lean: mocks.branchFind }) }) } }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn }) }))

import { publishCompanyIdentityUpdated } from '@/features/companies/services/company-events'

beforeEach(() => vi.clearAllMocks())

describe('aviso de identidade do CRM em tempo real (#189)', () => {
  it('publica no canal da empresa e no de cada filial, com só o id', async () => {
    mocks.branchFind.mockResolvedValue([{ _id: 'b1' }, { _id: 'b2' }])
    await publishCompanyIdentityUpdated('c1')
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({
      companyId: 'c1',
      event: 'company-identity-updated',
      payload: { companyId: 'c1' },
      extraChannels: ['private-company-c1-branch-b1', 'private-company-c1-branch-b2'],
    }))
  })

  it('falha ao listar as filiais (regressão): não derruba a gravação já feita, só registra no log', async () => {
    mocks.branchFind.mockRejectedValue(new Error('mongo fora'))
    await expect(publishCompanyIdentityUpdated('c1')).resolves.toBeUndefined()
    expect(mocks.publish).not.toHaveBeenCalled()
    expect(mocks.warn).toHaveBeenCalled()
  })
})
