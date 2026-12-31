import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ claimSale: vi.fn(), quoteAccept: vi.fn(), quoteCount: vi.fn(), cancelOpenQuotes: vi.fn() }))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db/models/Quote', () => ({ Quote: { findOneAndUpdate: (...args: unknown[]) => chain(mocks.quoteAccept(...args)), find: () => chain([]), countDocuments: mocks.quoteCount } }))
vi.mock('@/lib/db/models/Proposal', () => ({ Proposal: { find: () => chain([]), updateOne: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/features/funnel/services/quote-lifecycle', () => ({ cancelOpenQuotes: mocks.cancelOpenQuotes }))
vi.mock('@/features/clients/services/client-owner-sale', () => ({ claimClientOnSale: mocks.claimSale }))

import { acceptQuote, applyQuoteRules } from '@/features/funnel/services/lead-quote-rules'
import type { ILead } from '@/lib/db/models/Lead'
import { companyCtx } from '../../helpers/auth'

const CLIENT = new Types.ObjectId('c0000000000000000000000c')
const MARIA = new Types.ObjectId('e0000000000000000000000e')
const lead = { _id: new Types.ObjectId(), clientId: CLIENT, responsavelId: MARIA, etapa: 'venda_quente' } as unknown as ILead

beforeEach(() => vi.clearAllMocks())

describe('converter o lead — Fechou a venda (issue #86)', () => {
  it('a conversão leva o cliente sem dono ao responsável do lead', async () => {
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'convert', acceptedId: new Types.ObjectId(), composicao: [], recusados: [], total: null })
    expect(mocks.claimSale).toHaveBeenCalledWith(expect.anything(), { clientId: CLIENT, responsavelId: MARIA })
  })

  it('a aceitação devolve a cotação com o total gravado e a moeda, para o fato da venda (ZC-95)', async () => {
    const acceptedId = new Types.ObjectId()
    mocks.quoteAccept.mockReturnValue({ _id: acceptedId, total: 640 })
    const item = { _id: new Types.ObjectId(), quantidade: 2, precoUnitario: 320, subtotal: 640 }
    const plan = { kind: 'convert' as const, acceptedId, composicao: [item], recusados: [{ _id: new Types.ObjectId() }] as never, total: 640 }
    expect(await acceptQuote(companyCtx(['vendedor']), plan, new Date())).toEqual({ quoteId: acceptedId, valor: 640, moeda: 'BRL' })
    expect(mocks.quoteAccept.mock.calls[0]![0]).toMatchObject({ status: 'aberta', itens: { $size: 1 }, 'itens.0._id': item._id, 'itens.0.quantidade': 2, 'itens.0.precoUnitario': 320, 'itens.0.subtotal': 640 })
    mocks.quoteAccept.mockReturnValue(null)
    mocks.quoteCount.mockResolvedValue(0)
    await expect(acceptQuote(companyCtx(['vendedor']), plan, new Date())).rejects.toMatchObject({ code: 'QUOTE_NOT_OPEN' })
    // Ainda aberta, mas com itens ou preços diferentes dos usados no cálculo.
    mocks.quoteCount.mockResolvedValue(1)
    await expect(acceptQuote(companyCtx(['vendedor']), plan, new Date())).rejects.toMatchObject({ status: 409, code: 'STALE_QUOTE' })
  })

  it('perder ou voltar de etapa não mexe no dono', async () => {
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'lost', motivo: 'Preço' })
    await applyQuoteRules(companyCtx(['vendedor']), lead, { kind: 'back', etapa: 'lead' })
    expect(mocks.claimSale).not.toHaveBeenCalled()
    expect(mocks.cancelOpenQuotes).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ origem: 'volta_etapa', etapa: 'lead' }), expect.any(Date))
  })
})
