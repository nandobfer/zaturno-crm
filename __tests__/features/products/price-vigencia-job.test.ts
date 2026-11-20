import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ distinct: vi.fn(), publish: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn() } }))
vi.mock('@/lib/db/models/Product', () => ({ Product: { distinct: mocks.distinct } }))
vi.mock('@/features/products/services/catalog-events', () => ({ publishCatalogEvent: mocks.publish }))

import { notifyPriceVigencia } from '@/features/products/services/price-vigencia-job'

beforeEach(() => vi.clearAllMocks())

describe('rotina precos-virada-vigencia', () => {
  it('avisa cada empresa com preço começando hoje (Brasília), no canal do catálogo', async () => {
    mocks.distinct.mockResolvedValue(['c1', 'c2'])
    // 00:00:30 de 01/11 em Brasília = 03:00:30 UTC.
    expect(await notifyPriceVigencia(new Date('2026-11-01T03:00:30Z'))).toBe('2 empresa(s) com preço novo hoje')
    expect(mocks.distinct).toHaveBeenCalledWith('companyId', { 'precos.vigenteDesde': new Date('2026-11-01T00:00:00.000-03:00') })
    expect(mocks.publish).toHaveBeenCalledWith('c1', 'products-updated', { origem: 'vigencia' })
    expect(mocks.publish).toHaveBeenCalledTimes(2)
  })

  it('sem preço novo hoje: não publica nada', async () => {
    mocks.distinct.mockResolvedValue([])
    expect(await notifyPriceVigencia(new Date('2026-11-02T03:00:30Z'))).toBe('Nenhum preço novo hoje')
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
