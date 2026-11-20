/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [], isLoading: false }) }))
vi.mock('@/features/offers/hooks/useOffers', () => ({ useSaveOffer: () => ({ mutateAsync: vi.fn(), isPending: false }), useSetOfferActive: () => ({ mutate: vi.fn() }) }))
vi.mock('@/features/offers/hooks/useOfferUfs', () => ({ useOfferUfs: () => [] }))
vi.mock('@/features/offers/hooks/useOfferConditions', () => ({ useOfferConditions: () => ({ conditions: [], rotulos: {}, isLoading: false }) }))
vi.mock('@/features/offers/components/form/OfferItemsEditor', () => ({ OfferItemsEditor: () => null }))
vi.mock('@/features/offers/components/form/OfferSummaryPanel', () => ({ OfferSummaryPanel: () => null }))
vi.mock('@/features/offers/components/OfferDeleteDialog', () => ({ OfferDeleteDialog: () => null }))

import { DiscountField } from '@/features/offers/components/shared/DiscountField'
import { OfferForm } from '@/features/offers/components/form/OfferForm'
import { discountSchema } from '@/features/offers/schemas'

afterEach(() => cleanup())

const MESSAGE = 'O desconto em % deve estar entre 0 e 100'

describe('desconto acima de 100% na oferta (BUG-19)', () => {
  it('o sistema confere o limite com a mensagem pt-BR que já existe', () => {
    const result = discountSchema.safeParse({ tipo: 'percentual', valor: 150 })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([MESSAGE])
  })

  it('o campo % não tem limites do navegador e mostra uma única mensagem, ligada ao campo', () => {
    render(<DiscountField value={{ tipo: 'percentual', valor: 150 }} onChange={vi.fn()} prices={null} error={MESSAGE} />)
    const input = screen.getByLabelText('Desconto (%)')
    expect(input.hasAttribute('max')).toBe(false)
    expect(input.hasAttribute('min')).toBe(false)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    const messages = screen.getAllByText(MESSAGE)
    expect(messages).toHaveLength(1)
    expect(input.getAttribute('aria-describedby')).toBe(messages[0]!.id)
  })

  it('o formulário da oferta desliga a validação do navegador (sem balão)', () => {
    const { container } = render(<OfferForm offer={null} />)
    expect(container.querySelector('form')?.noValidate).toBe(true)
  })
})
