/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { OfferDto } from '@/features/offers/types'

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), save: vi.fn(), can: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }), useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({ useCompanyBranches: () => ({ data: [], isLoading: false }) }))
vi.mock('@/features/offers/hooks/useOffers', () => ({
  useSaveOffer: () => ({ mutateAsync: mocks.save, isPending: false }),
  useSetOfferActive: () => ({ mutate: vi.fn() }),
}))
vi.mock('@/features/offers/hooks/useOfferUfs', () => ({ useOfferUfs: () => [] }))
vi.mock('@/features/offers/hooks/useOfferConditions', () => ({ useOfferConditions: () => ({ conditions: [], rotulos: {}, isLoading: false }) }))
vi.mock('@/features/offers/components/form/OfferItemsEditor', () => ({ OfferItemsEditor: () => null }))
vi.mock('@/features/offers/components/form/OfferSummaryPanel', () => ({ OfferSummaryPanel: () => null }))
vi.mock('@/features/offers/components/OfferDeleteDialog', () => ({ OfferDeleteDialog: () => null }))

import { OfferForm } from '@/features/offers/components/form/OfferForm'

const OFFER = {
  id: 'o1', codigo: 'OF-0001', nome: 'Safra', descricao: '', ativa: true, situacao: 'vigente',
  vigencia: { inicio: '2026-10-01T03:00:00.000Z', fim: null }, vigenciaDias: { inicio: '2026-10-01', fim: '', indeterminada: true },
  filiais: 'todas', ufs: [], itens: [], campanhasVinculadas: [], travada: false,
} as unknown as OfferDto

const nome = () => screen.getByLabelText(/^Nome da oferta/) as HTMLInputElement
const dialogOpen = () => screen.queryByText('Descartar as alterações?') !== null
const editName = async (value: string) => {
  fireEvent.change(nome(), { target: { value } })
  await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})
afterEach(() => cleanup())

describe('oferta com alterações não salvas (#59)', () => {
  it('a trilha de volta abre o aviso; descartar restaura e segue para a lista', async () => {
    render(<OfferForm offer={OFFER} />)
    await editName('Safra 2027')
    fireEvent.click(screen.getByRole('link', { name: 'Ofertas' }))
    expect(dialogOpen()).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/ofertas'))
    expect(nome().value).toBe('Safra')
  })

  it('salvar e continuar com o nome inválido mantém a pessoa na tela com o erro no campo', async () => {
    render(<OfferForm offer={OFFER} />)
    await editName('S')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(dialogOpen()).toBe(false))
    expect(mocks.save).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
    expect(screen.getByText('Informe ao menos 2 caracteres')).toBeTruthy()
  })

  it('nova oferta: salvar e continuar cria a oferta e segue para o destino pedido', async () => {
    mocks.save.mockResolvedValue({ ...OFFER, id: 'o9', nome: 'Inverno' })
    render(<OfferForm offer={null} />)
    fireEvent.change(nome(), { target: { value: 'Inverno' } })
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/ofertas'))
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Inverno' }))
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('nova oferta salva: a sentinela sai antes de trocar "nova" pela oferta, e o voltar não reabre o formulário vazio (ZC-59)', async () => {
    mocks.save.mockResolvedValue({ ...OFFER, id: 'o9', nome: 'Inverno' })
    const log: string[] = []
    mocks.replace.mockImplementation((href: string) => log.push(`replace ${href}`))
    const pushState = vi.spyOn(window.history, 'pushState')
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {
      log.push('back')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    render(<OfferForm offer={null} />)
    fireEvent.change(nome(), { target: { value: 'Inverno' } })
    // Com alteração, a sentinela (mesma URL) entra no histórico.
    await waitFor(() => expect(pushState).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Criar oferta' }))
    await waitFor(() => expect(log).toContain('replace /acme/ofertas/o9'))
    expect(log.filter((entry) => entry === 'back')).toHaveLength(1)
    expect(log.indexOf('back')).toBeLessThan(log.indexOf('replace /acme/ofertas/o9'))
    back.mockRestore()
    pushState.mockRestore()
  })

  it('sem permissão para editar, sair não pede aviso', () => {
    mocks.can.mockReturnValue(false)
    render(<OfferForm offer={OFFER} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(dialogOpen()).toBe(false)
    expect(mocks.push).toHaveBeenCalledWith('/acme/ofertas')
  })
})
