/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  preview: { data: undefined as unknown, mutate: vi.fn(), reset: vi.fn() },
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/portfolios/hooks/usePortfolioMutations', () => ({ useTransferPreview: () => mocks.preview }))

import { TransferDialog } from '@/features/portfolios/components/clients/TransferDialog'
import { PortfolioMovementBadges } from '@/features/portfolios/components/badges/PortfolioBadges'
import { ReturnWarningBanner } from '@/features/portfolio/components/ReturnWarningBanner'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.preview.data = undefined
})
afterEach(cleanup)

describe('tela Carteiras (issue #88)', () => {
  it('confirmação da transferência: "{n} clientes saem de João e vão para Maria" e quem fica de fora', () => {
    mocks.preview.data = { selecionados: 32, elegiveis: 30, foraDaFilial: 2, jaDoDestino: 0, foraDoEscopo: 0, origens: [{ id: 'j', nome: 'João', total: 30 }], paraNome: 'Maria', destinoElegivel: true }
    const onConfirm = vi.fn()
    const target = { clientIds: ['a', 'b'], paraId: 'm', paraNome: 'Maria' }
    render(<TransferDialog target={target} pending={false} onOpenChange={vi.fn()} onConfirm={onConfirm} />)
    expect(mocks.preview.mutate).toHaveBeenCalledWith({ clientIds: ['a', 'b'], paraId: 'm' })
    expect(screen.getByText('30 clientes saem de João e vão para Maria')).toBeTruthy()
    expect(screen.getByText('2 clientes de filial sem acesso de Maria ficam de fora.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Transferir/ }))
    expect(onConfirm).toHaveBeenCalledWith(target)
  })

  it('sem cliente elegível, a confirmação não transfere', () => {
    mocks.preview.data = { selecionados: 1, elegiveis: 0, foraDaFilial: 1, jaDoDestino: 0, foraDoEscopo: 0, origens: [], paraNome: 'Maria', destinoElegivel: true }
    const onConfirm = vi.fn()
    render(<TransferDialog target={{ clientIds: ['a'], paraId: 'm', paraNome: 'Maria' }} pending={false} onOpenChange={vi.fn()} onConfirm={onConfirm} />)
    expect(screen.getByText('Nenhum cliente selecionado pode ir para Maria.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Nada a transferir' }))
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('selos "Provisório: {nome} até dd/mm" e "Volta ao Bolsão em {n} dias"; sem nada, nenhum selo', () => {
    const { container, rerender } = render(<PortfolioMovementBadges cobertura={{ provisorioId: 'a', provisorioNome: 'Ana', fim: '2026-10-31' }} voltaAoBolsaoEm={15} />)
    expect(screen.getByText('Provisório: Ana até 31/10')).toBeTruthy()
    expect(screen.getByText('Volta ao Bolsão em 15 dias')).toBeTruthy()
    rerender(<PortfolioMovementBadges cobertura={null} voltaAoBolsaoEm={null} />)
    expect(container.textContent).toBe('')
  })

  it('faixa da Minha carteira: "{n} clientes voltam ao Bolsão em breve" e "Ver os clientes" aplica o filtro', () => {
    const onShow = vi.fn()
    const { rerender, container } = render(<ReturnWarningBanner total={3} active={false} onShow={onShow} />)
    expect(container.textContent).toContain('clientes voltam ao Bolsão em breve')
    fireEvent.click(screen.getByRole('button', { name: 'Ver os clientes' }))
    expect(onShow).toHaveBeenCalled()
    rerender(<ReturnWarningBanner total={0} active={false} onShow={onShow} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
