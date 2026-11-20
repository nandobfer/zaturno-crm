/** @vitest-environment jsdom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { OfferDto } from '@/features/offers/types'

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), save: vi.fn(), setActive: vi.fn(), can: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [], isLoading: false }) }))
vi.mock('@/features/offers/hooks/useOffers', () => ({
  useSaveOffer: () => ({ mutateAsync: mocks.save, isPending: false }),
  useSetOfferActive: () => ({ mutate: mocks.setActive }),
}))
vi.mock('@/features/offers/hooks/useOfferUfs', () => ({ useOfferUfs: () => [] }))
vi.mock('@/features/offers/hooks/useOfferConditions', () => ({ useOfferConditions: () => ({ conditions: [], rotulos: {}, isLoading: false }) }))
vi.mock('@/features/offers/components/form/OfferItemsEditor', () => ({ OfferItemsEditor: () => null }))
vi.mock('@/features/offers/components/form/OfferSummaryPanel', () => ({ OfferSummaryPanel: () => null }))
vi.mock('@/features/offers/components/OfferDeleteDialog', () => ({ OfferDeleteDialog: () => null }))

import { OfferForm } from '@/features/offers/components/form/OfferForm'
import { useOfferForm } from '@/features/offers/hooks/useOfferForm'
import { endedAtLabel } from '@/features/offers/utils/vigencia'

const OFFER = {
  id: 'o1', codigo: 'OF-0001', nome: 'Safra', descricao: '', ativa: true, situacao: 'vigente',
  vigencia: { inicio: '2026-10-01T03:00:00.000Z', fim: null }, vigenciaDias: { inicio: '2026-10-01', fim: '', indeterminada: true },
  filiais: 'todas', ufs: [], itens: [], campanhasVinculadas: [], travada: false,
} as unknown as OfferDto
const ENDED = {
  ...OFFER, situacao: 'encerrada',
  vigencia: { inicio: '2026-10-07T03:00:00.000Z', fim: '2026-10-15T02:59:59.999Z' }, vigenciaDias: { inicio: '2026-10-07', fim: '2026-10-14', indeterminada: false },
} as unknown as OfferDto

const toggles = () => screen.getAllByLabelText('Oferta ativa') as HTMLButtonElement[]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})
afterEach(() => cleanup())

describe('endedAtLabel (#78)', () => {
  it('vigência terminada vira "Encerrada em" no dia de Brasília; em vigor ou sem término, null', () => {
    const now = new Date('2026-10-20T12:00:00Z')
    expect(endedAtLabel('2026-10-15T02:59:59.999Z', now)).toBe('Encerrada em 14/10/2026')
    expect(endedAtLabel('2026-10-31T02:59:59.999Z', now)).toBeNull()
    expect(endedAtLabel(null, now)).toBeNull()
  })
})

describe('página da oferta: um único "Oferta ativa", no painel lateral (#78)', () => {
  it('nova oferta: um interruptor só, campo do formulário (grava ao criar)', async () => {
    mocks.save.mockResolvedValue({ ...OFFER, id: 'o9' })
    render(<OfferForm offer={null} />)
    expect(toggles()).toHaveLength(1)
    fireEvent.click(toggles()[0]!)
    fireEvent.change(screen.getByLabelText(/^Nome da oferta/), { target: { value: 'Inverno' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar oferta' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Inverno', ativa: false })))
    expect(mocks.setActive).not.toHaveBeenCalled()
  })

  it('oferta sem trava: o interruptor suja o formulário e só grava com Salvar', async () => {
    render(<OfferForm offer={OFFER} />)
    expect(toggles()).toHaveLength(1)
    fireEvent.click(toggles()[0]!)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    expect(mocks.setActive).not.toHaveBeenCalled()
  })

  it('oferta travada por campanha: um interruptor só, que grava na hora', () => {
    render(<OfferForm offer={{ ...OFFER, travada: true }} />)
    expect(toggles()).toHaveLength(1)
    fireEvent.click(toggles()[0]!)
    expect(mocks.setActive).toHaveBeenCalledWith({ id: 'o1', ativa: false })
  })

  it('mudar a vigência encerrada para o futuro libera o interruptor, ao vivo, antes de salvar', () => {
    const { result } = renderHook(() => useOfferForm(ENDED))
    expect(result.current.endedAt).toBe('Encerrada em 14/10/2026')
    act(() => result.current.form.setValue('vigencia', { inicio: '2099-01-01', fim: '2099-01-31', indeterminada: false }, { shouldDirty: true }))
    expect(result.current.endedAt).toBeNull()
    act(() => result.current.form.setValue('vigencia', { inicio: '2026-10-07', fim: '', indeterminada: true }, { shouldDirty: true }))
    expect(result.current.endedAt).toBeNull()
  })

  it('vigência terminada: desligado e travado com "Encerrada em", mesmo gravada como ativa', () => {
    render(<OfferForm offer={ENDED} />)
    const [toggle] = toggles()
    expect(toggles()).toHaveLength(1)
    expect(toggle!.getAttribute('aria-checked')).toBe('false')
    expect(toggle!.disabled).toBe(true)
    expect(toggle!.closest('[title]')?.getAttribute('title')).toBe('Encerrada em 14/10/2026')
  })
})
