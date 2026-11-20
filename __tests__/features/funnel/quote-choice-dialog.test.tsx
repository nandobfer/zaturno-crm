/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { QuoteDto } from '@/features/funnel/types'

const mocks = vi.hoisted(() => ({ quotes: { data: [] as unknown[], isLoading: false, isError: false, refetch: vi.fn() } }))
vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/funnel/hooks/useQuotes', () => ({ useQuotes: () => mocks.quotes }))

import { QuoteChoiceDialog } from '@/features/funnel/components/quotes/QuoteChoiceDialog'

const quote = (id: string, total: number, propostas = 0, status: QuoteDto['status'] = 'aberta'): QuoteDto => ({
  id, leadId: 'l1', status, total, economia: 0, criadaEm: '2026-10-05T12:00:00Z', itensAlteradosEm: '2026-10-05T12:00:00Z', canceladaEm: null, propostas,
  itens: [{ id: `i-${id}`, productId: null, offerId: null, ofertaNome: null, descricao: 'Pneu', unidade: 'un', quantidade: 1, precoTabela: null, pisoPreco: total, precoUnitario: total, subtotal: total }],
})

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

describe('Conversão com a escolha da cotação aceita (TEL-007)', () => {
  it('com A e B abertas, escolhe B e avisa que A será cancelada com as propostas (CA-011)', () => {
    mocks.quotes = { ...mocks.quotes, data: [quote('A', 55800, 2), quote('B', 41200), quote('C', 10, 0, 'cancelada')] }
    const onConfirm = vi.fn()
    render(<QuoteChoiceDialog open leadId="l1" leadName="Auto Center" lockedQuoteId={null} onCancel={vi.fn()} onConfirm={onConfirm} />)
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    const convert = screen.getByRole('button', { name: /Converter lead/ }) as HTMLButtonElement
    expect(convert.disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('radio')[1]!)
    expect(screen.getByText(/A outra cotação aberta será cancelada, com 2 propostas ligadas\./)).toBeTruthy()
    fireEvent.click(convert)
    expect(onConfirm).toHaveBeenCalledWith('B', null)
  })

  it('uma só cotação aberta vem marcada; o vendedor só confirma (CA-012)', () => {
    mocks.quotes = { ...mocks.quotes, data: [quote('A', 55800)] }
    const onConfirm = vi.fn()
    render(<QuoteChoiceDialog open leadId="l1" leadName="Auto Center" lockedQuoteId={null} onCancel={vi.fn()} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: /Converter lead/ }))
    expect(onConfirm).toHaveBeenCalledWith('A', null)
  })

  it('cotação com alternativas: todas vêm marcadas, desmarcar tira o item e o valor convertido (#122)', () => {
    const item = (id: string, descricao: string, subtotal: number) => ({ id, productId: null, offerId: null, ofertaNome: null, descricao, unidade: 'un', quantidade: 4, precoTabela: null, pisoPreco: subtotal / 4, precoUnitario: subtotal / 4, subtotal, aceito: true })
    mocks.quotes = { ...mocks.quotes, data: [{ ...quote('A', 12363.2), itens: [item('h', 'Pneu 112H', 6395.6), item('t', 'Pneu 112T', 5967.6)] }] }
    const onConfirm = vi.fn()
    render(<QuoteChoiceDialog open leadId="l1" leadName="Auto Center" lockedQuoteId={null} onCancel={vi.fn()} onConfirm={onConfirm} />)
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(boxes.map((box) => box.checked)).toEqual([true, true])
    expect(screen.getByText('R$ 12.363,20', { selector: 'span.font-semibold' })).toBeTruthy()

    fireEvent.click(screen.getByText('4 un · Pneu 112T'))
    fireEvent.click(screen.getByRole('button', { name: /Converter lead/ }))
    expect(onConfirm).toHaveBeenCalledWith('A', ['h'])
  })

  it('sem nenhum item marcado não converte', () => {
    const item = (id: string) => ({ id, productId: null, offerId: null, ofertaNome: null, descricao: `Pneu ${id}`, unidade: 'un', quantidade: 1, precoTabela: null, pisoPreco: 10, precoUnitario: 10, subtotal: 10, aceito: true })
    mocks.quotes = { ...mocks.quotes, data: [{ ...quote('A', 20), itens: [item('h'), item('t')] }] }
    render(<QuoteChoiceDialog open leadId="l1" leadName="Auto Center" lockedQuoteId={null} onCancel={vi.fn()} onConfirm={vi.fn()} />)
    fireEvent.click(screen.getByText('1 un · Pneu h'))
    fireEvent.click(screen.getByText('1 un · Pneu t'))
    expect(screen.getByRole('alert').textContent).toContain('Marque ao menos um item')
    expect((screen.getByRole('button', { name: /Converter lead/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('cancelar não converte', () => {
    mocks.quotes = { ...mocks.quotes, data: [quote('A', 100)] }
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<QuoteChoiceDialog open leadId="l1" leadName="Auto Center" lockedQuoteId={null} onCancel={onCancel} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
