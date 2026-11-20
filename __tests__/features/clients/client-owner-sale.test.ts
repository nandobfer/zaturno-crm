import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  setClientSeller: vi.fn(),
  logError: vi.fn(),
  touchClientContact: vi.fn(),
  clientFindOne: vi.fn(),
  clientUpdateOne: vi.fn(),
  coverageProvisorioFor: vi.fn(),
}))

const chain = (value: () => unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/features/conversations/services/portfolio-effects', () => ({ setClientSeller: mocks.setClientSeller }))
vi.mock('@/features/clients/services/client-contact', () => ({ touchClientContact: mocks.touchClientContact }))
vi.mock('@/features/portfolios/services/effective-seller', () => ({ coverageProvisorioFor: mocks.coverageProvisorioFor }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { findOne: (...a: unknown[]) => chain(() => mocks.clientFindOne(...a)), updateOne: mocks.clientUpdateOne } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ error: mocks.logError, info: vi.fn() }) }))

import { claimClientOnSale } from '@/features/clients/services/client-owner-sale'
import { companyCtx, IDS } from '../../helpers/auth'

const CLIENT = 'c0000000000000000000000c'
const MARIA = 'e0000000000000000000000e'
const JOAO = 'd0000000000000000000000d'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.setClientSeller.mockResolvedValue(true)
  mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: null })
  mocks.clientUpdateOne.mockResolvedValue({ modifiedCount: 1 })
  mocks.coverageProvisorioFor.mockResolvedValue(null)
})

describe('Fechou a venda (issues #86 e #245)', () => {
  it('cliente sem dono: o responsável do lead vira o dono', async () => {
    await expect(claimClientOnSale(companyCtx(['gerente']), { clientId: CLIENT, responsavelId: MARIA })).resolves.toBe(true)
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, CLIENT, MARIA, { userId: IDS.user, authId: 'auth-1' }, 'venda')
  })

  it('cliente de outra vendedora (issue #245): o responsável pela venda passa a ser o dono', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: JOAO })
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: CLIENT, responsavelId: MARIA })).resolves.toBe(true)
    expect(mocks.setClientSeller).toHaveBeenCalledWith(IDS.companyA, CLIENT, MARIA, expect.anything(), 'venda')
    expect(mocks.touchClientContact).toHaveBeenCalledWith(IDS.companyA, CLIENT)
  })

  it('venda pela própria dona: o dono não muda e o prazo para vender cliente do Bolsão termina', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: MARIA })
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: CLIENT, responsavelId: MARIA })).resolves.toBe(false)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
    const [filter, update] = mocks.clientUpdateOne.mock.calls[0]!
    expect(filter).toMatchObject({ companyId: IDS.companyA, carteiraTeste: { $ne: null } })
    expect(update).toEqual({ $set: { carteiraTeste: null } })
  })

  it('cobertura temporária: a venda do provisório não tira o cliente do titular', async () => {
    mocks.clientFindOne.mockReturnValue({ _id: CLIENT, vendedorId: JOAO })
    mocks.coverageProvisorioFor.mockResolvedValue(MARIA)
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: CLIENT, responsavelId: MARIA })).resolves.toBe(false)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
  })

  it('sem cliente ou sem responsável: nada muda', async () => {
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: CLIENT, responsavelId: null })).resolves.toBe(false)
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: null, responsavelId: MARIA })).resolves.toBe(false)
    expect(mocks.setClientSeller).not.toHaveBeenCalled()
  })

  it('falha não derruba a venda: fica no log', async () => {
    mocks.setClientSeller.mockRejectedValue(new Error('mongo fora'))
    await expect(claimClientOnSale(companyCtx(['vendedor']), { clientId: CLIENT, responsavelId: MARIA })).resolves.toBe(false)
    expect(mocks.logError).toHaveBeenCalled()
  })
})
