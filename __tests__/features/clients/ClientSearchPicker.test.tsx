/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ useClients: vi.fn(), refetch: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/clients/hooks/useClients', () => ({ useClients: mocks.useClients }))

import { ClientSearchPicker } from '@/features/clients/components/picker/ClientSearchPicker'

const client = (id: string, over: Record<string, unknown> = {}) => ({ id, razaoSocial: `Razão ${id}`, nomeFantasia: null, documento: '11222333000181', cidade: 'Curitiba', uf: 'PR', optOut: null, ...over })
const result = (items: unknown[], over: Record<string, unknown> = {}) => ({ data: { pages: [{ items }] }, isLoading: false, isError: false, refetch: mocks.refetch, ...over })

beforeEach(() => {
  vi.useFakeTimers()
  mocks.useClients.mockReturnValue(result([client('a'), client('b', { optOut: { em: '', motivo: 'manual' } })]))
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe('seletor de clientes compartilhado (Novo lead, Vincular, Nova conversa)', () => {
  it('busca com debounce, item escolhido destacado, rótulo e bloqueio por quem usa', () => {
    const onPick = vi.fn()
    render(<ClientSearchPicker onPick={onPick} selectedId="a" debounceMs={500} isDisabled={(item) => Boolean(item.optOut)} trailing={(item) => (item.optOut ? 'Opt-out' : 'Escolher')} emptyText="Nada" />)
    expect(screen.getByText('Razão a').closest('button')!.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getAllByText('11.222.333/0001-81 · Curitiba/PR')).toHaveLength(2)
    expect(screen.getByText('Razão b').closest('button')!.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByText('Razão a'))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }))

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar cliente' }), { target: { value: ' trans ' } })
    act(() => void vi.advanceTimersByTime(499))
    expect(mocks.useClients).not.toHaveBeenLastCalledWith(expect.objectContaining({ busca: 'trans' }))
    act(() => void vi.advanceTimersByTime(1))
    expect(mocks.useClients).toHaveBeenLastCalledWith({ busca: 'trans', filial: [], vendedor: [] })
  })

  it('nome longo não alarga o modal: o seletor contém a largura, o nome corta com o texto completo no title e o rótulo não encolhe (#80)', () => {
    const LONG_NAME = 'FERNANDO BURGOS FERNANDES DESENVOLVIMENTO DE SOFTWARE LTDA'
    mocks.useClients.mockReturnValue(result([client('longo', { razaoSocial: LONG_NAME, nomeFantasia: 'nandoburgos.dev' })]))
    render(<ClientSearchPicker onPick={vi.fn()} trailing={() => 'Já no funil'} emptyText="Nada" className="do-consumidor" />)

    const nome = screen.getByText(LONG_NAME)
    expect(nome.classList.contains('truncate')).toBe(true)
    expect(nome.getAttribute('title')).toBe(LONG_NAME)

    const detalhe = screen.getByText('11.222.333/0001-81 · nandoburgos.dev · Curitiba/PR')
    expect(detalhe.classList.contains('truncate')).toBe(true)
    expect(detalhe.getAttribute('title')).toBe('11.222.333/0001-81 · nandoburgos.dev · Curitiba/PR')

    // A raiz não exporta a largura do conteúdo para o diálogo e mantém a classe de quem usa.
    const root = nome.closest('.contain-inline-size')
    expect(root).not.toBeNull()
    expect(root!.classList.contains('min-w-0')).toBe(true)
    expect(root!.classList.contains('do-consumidor')).toBe(true)

    expect(screen.getByText('Já no funil').classList.contains('shrink-0')).toBe(true)
  })

  it('vazio com a ação de quem usa; erro com tentar novamente', () => {
    mocks.useClients.mockReturnValue(result([]))
    const { rerender } = render(<ClientSearchPicker onPick={vi.fn()} emptyText="Nenhum cliente" emptyAction={<button type="button">Novo cliente</button>} />)
    expect(screen.getByText('Nenhum cliente')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Novo cliente' })).toBeTruthy()
    mocks.useClients.mockReturnValue(result([], { isError: true }))
    rerender(<ClientSearchPicker onPick={vi.fn()} emptyText="Nenhum cliente" />)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(mocks.refetch).toHaveBeenCalled()
  })
})
