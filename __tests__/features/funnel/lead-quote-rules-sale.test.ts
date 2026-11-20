import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ claimSale: vi.fn(), quoteUpdateOne: vi.fn(), cancelOpenQuotes: vi.fn() }))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Quote', () => ({ Quote: { updateOne: mocks.quoteUpdateOne, find: () => chain([]), countDocuments: vi.fn() } }))
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { find: () => chain([]), updateOne: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/features/funnel/services/quote-lifecycle', () => ({ cancelOpenQuotes: mocks.cancelOpenQuotes }))
vi.mock('@/features/clients/services/client-owner-sale', () => ({ claimClientOnSale: mocks.claimSale }))

import { applyQuoteRules } from '@/features/funnel/services/lead-quote-rules'
import type { ILead } from '@/lib/db/models/Lead'
import { companyCtx } from '../../helpers/auth'

const CLIENT = new Types.ObjectId('c0000000000000000000000c')
const MARIA = new Types.ObjectId('e0000000000000000000000e')
const lead = { _id: new Types.ObjectId(), clientId: CLIENT, responsavelId: MARIA, etapa: 'venda_quente' } as unknown as ILead

beforeEach(() => vi.clearAllMocks())

describe('converter o lead — Fechou a venda (issue #86)', () => {
  it('a conversão leva o cliente sem dono ao responsável do lead', async () => {
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'convert', acceptedId: new Types.ObjectId(), recusados: [], total: null })
    expect(mocks.claimSale).toHaveBeenCalledWith(expect.anything(), { clientId: CLIENT, responsavelId: MARIA })
  })

  it('perder ou voltar de etapa não mexe no dono', async () => {
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'lost', motivo: 'Preço' })
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'back', etapa: 'lead' })
    expect(mocks.claimSale).not.toHaveBeenCalled()
    expect(mocks.cancelOpenQuotes).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ origem: 'volta_etapa', etapa: 'lead' }), expect.any(Date))
  })
})
