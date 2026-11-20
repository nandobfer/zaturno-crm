import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

/** Valor convertido: soma das cotações aceitas de cada lead. */

const mocks = vi.hoisted(() => ({ quotes: [] as unknown[], quoteFilter: null as unknown }))

vi.mock('@/lib/db/models/Quote', () => ({
  Quote: {
    find: (filter: unknown) => {
      mocks.quoteFilter = filter
      return { select: () => ({ lean: () => Promise.resolve(mocks.quotes) }) }
    },
  },
}))

import { convertedValueByLead, convertedValueTotal } from '@/features/dashboard/services/converted-value'

const COMPANY = '64b0000000000000000000c1'
const LEAD_A = new Types.ObjectId()
const LEAD_B = new Types.ObjectId()

beforeEach(() => {
  mocks.quotes = [
    { leadId: LEAD_A, total: 400 },
    { leadId: LEAD_A, total: 100.005 },
    { leadId: LEAD_B, total: 900 },
  ]
})

describe('valor convertido (cotações aceitas)', () => {
  it('soma as cotações aceitas por lead, só da empresa e dos leads pedidos', async () => {
    const values = await convertedValueByLead(COMPANY, [LEAD_A, LEAD_B])
    expect(Object.fromEntries(values)).toEqual({ [String(LEAD_A)]: 500.01, [String(LEAD_B)]: 900 })
    expect(mocks.quoteFilter).toMatchObject({ companyId: COMPANY, status: 'aceita' })
    expect(await convertedValueTotal(COMPANY, [LEAD_A, LEAD_B])).toBe(1400.01)
  })

  it('sem leads não consulta', async () => {
    mocks.quoteFilter = null
    expect((await convertedValueByLead(COMPANY, [])).size).toBe(0)
    expect(mocks.quoteFilter).toBeNull()
  })
})
