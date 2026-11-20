import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRoleLike } from '@nandobfer/perfix'

const mocks = vi.hoisted(() => ({ loadViewAsTarget: vi.fn() }))
vi.mock('@/lib/auth/view-as', () => ({ loadViewAsTarget: mocks.loadViewAsTarget }))

import { eligibleSellerScope, isEligibleSeller, scopeCoversBranch } from '@/features/conversations/services/seller-eligibility'
import { IDS, makeRoleRow, vinculo } from '../../helpers/auth'

const SELLER = '888888888888888888888888'
const target = (roles: string[], links = [vinculo(IDS.companyA, [IDS.branch1])], ativo = true) => ({
  id: SELLER,
  nome: 'Vendedor',
  ativo,
  roles: roles.map((slug) => toRoleLike(makeRoleRow(slug))),
  extra: links,
})

beforeEach(() => vi.clearAllMocks())

describe('vendedor elegível para receber a conversa', () => {
  it('vendedor ativo, vinculado à filial da conversa e com "assumir" é elegível', async () => {
    mocks.loadViewAsTarget.mockResolvedValue(target(['vendedor']))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch1)).toBe(true)
  })

  it('fora da filial da conversa (ou conversa sem filial) não é elegível', async () => {
    mocks.loadViewAsTarget.mockResolvedValue(target(['vendedor']))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch2)).toBe(false)
    expect(await isEligibleSeller(IDS.companyA, SELLER, null)).toBe(false)
  })

  it('desativado, inexistente, sem vínculo com a empresa ou sem conversations.take não é elegível', async () => {
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['vendedor'], undefined, false))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch1)).toBe(false)
    mocks.loadViewAsTarget.mockResolvedValueOnce(null)
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch1)).toBe(false)
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['vendedor'], [vinculo(IDS.companyB, [IDS.branch1])]))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch1)).toBe(false)
    // Diretoria vê conversas, mas não assume.
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['diretoria']))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch1)).toBe(false)
    expect(await isEligibleSeller(IDS.companyA, null, IDS.branch1)).toBe(false)
  })

  it('Admin (coringa, sem escopos) é elegível em qualquer empresa e filial', async () => {
    mocks.loadViewAsTarget.mockResolvedValue(target(['admin'], []))
    expect(await isEligibleSeller(IDS.companyA, SELLER, IDS.branch2)).toBe(true)
  })

  it('escopo de recebimento (GO-DEV-710): filiais do vínculo, global ou nenhum; conversa sem filial só com global', async () => {
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['supervisor'], [vinculo(IDS.companyA, [IDS.branch1, IDS.branch2])]))
    expect(await eligibleSellerScope(IDS.companyA, SELLER)).toEqual([IDS.branch1, IDS.branch2])
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['admin'], []))
    expect(await eligibleSellerScope(IDS.companyA, SELLER)).toBe('global')
    mocks.loadViewAsTarget.mockResolvedValueOnce(target(['diretoria']))
    expect(await eligibleSellerScope(IDS.companyA, SELLER)).toBeNull()
    expect(scopeCoversBranch('global', null)).toBe(true)
    expect(scopeCoversBranch([IDS.branch1], null)).toBe(false)
    expect(scopeCoversBranch([IDS.branch1], IDS.branch1)).toBe(true)
    expect(scopeCoversBranch(null, IDS.branch1)).toBe(false)
  })
})
