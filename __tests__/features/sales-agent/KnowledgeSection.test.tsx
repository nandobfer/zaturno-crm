/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { KnowledgeCardDto } from '@/features/sales-agent/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), remove: vi.fn(), cards: [] as KnowledgeCardDto[] }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/products/components/settings/ProductAttributesSection', () => ({
  ProductAttributesSection: ({ canManage }: { canManage: boolean }) => <div data-testid="atributos">{canManage ? 'gerenciar' : 'ler'}</div>,
}))
vi.mock('@/features/sales-agent/components/settings/NewFamilyForm', () => ({ NewFamilyForm: () => <button type="button">Nova família</button> }))
vi.mock('@/features/sales-agent/components/settings/KnowledgeCardDialog', () => ({ KnowledgeCardDialog: () => null }))
vi.mock('@/features/sales-agent/components/settings/knowledge-base/KnowledgeBaseSection', () => ({ KnowledgeBaseSection: () => <section data-testid="base-conhecimento" /> }))
vi.mock('@/features/sales-agent/components/settings/useSectionForm', () => ({
  useSectionForm: (_section: string, _resolver: unknown, saved: Record<string, unknown>) => ({ form: useForm({ defaultValues: saved }), dirty: false, submit: vi.fn(), pending: false, undo: vi.fn() }),
}))
vi.mock('@/features/sales-agent/hooks/useSalesAgent', () => ({
  useKnowledgeCards: () => ({ data: { familiaAtributo: { chave: 'linha', rotulo: 'Linha' }, fichas: mocks.cards }, isLoading: false, isError: false, refetch: vi.fn() }),
  useSuggestKnowledgeCards: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteKnowledgeCard: () => ({ mutate: mocks.remove, isPending: false, variables: undefined }),
}))

import { KnowledgeSection } from '@/features/sales-agent/components/settings/KnowledgeSection'
import { FAMILY_DELETE_BLOCKED } from '@/features/sales-agent/components/settings/KnowledgeCardList'

const card = (familia: string, patch: Partial<KnowledgeCardDto> = {}): KnowledgeCardDto => ({
  id: null, familia, produtos: 2, paraQueServe: '', quandoIndicar: '', quandoNaoIndicar: '', diferenciais: [], faq: [], familiaSuperior: null, ativa: false, sugeridaPorIa: false, atualizadaEm: null, ...patch,
})
const lista = { chave: 'linha', rotulo: 'Linha', tipo: 'lista', opcoes: ['Lanches', 'Porções'], interno: false }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.cards = []
})

describe('aba Conhecimento editável', () => {
  it('com settings.products.manage: gerencia os atributos ali mesmo e o vazio aponta para eles', () => {
    mocks.can.mockImplementation((key: string) => key === 'settings.products.manage')
    render(<KnowledgeSection saved={{ familiaAtributo: null }} attributes={[]} aiAvailable onDirtyChange={vi.fn()} />)
    expect(screen.getByTestId('atributos').textContent).toBe('gerenciar')
    expect(screen.getByText(/Crie em "Atributos do produto", acima/)).toBeTruthy()
  })

  it('sem permissão de produtos: sem a seção de atributos e com a orientação', () => {
    mocks.can.mockReturnValue(false)
    render(<KnowledgeSection saved={{ familiaAtributo: null }} attributes={[]} aiAvailable onDirtyChange={vi.fn()} />)
    expect(screen.queryByTestId('atributos')).toBeNull()
    expect(screen.getByText(/Peça a quem gerencia/)).toBeTruthy()
  })

  it('excluir ficha pede confirmação; família sem ficha não pode ser excluída', () => {
    mocks.can.mockReturnValue(true)
    mocks.cards = [card('Lanches'), card('Porções', { id: 'c1', paraQueServe: 'Acompanhar o lanche', ativa: true })]
    render(<KnowledgeSection saved={{ familiaAtributo: 'linha' }} attributes={[lista]} aiAvailable onDirtyChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Nova família' })).toBeTruthy()

    const blocked = screen.getByRole('button', { name: 'Excluir Lanches' })
    expect(blocked.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(blocked)
    expect(screen.queryByText('Excluir a ficha de Lanches?')).toBeNull()
    expect(FAMILY_DELETE_BLOCKED).toContain('não pode ser excluída')

    fireEvent.click(screen.getByRole('button', { name: 'Excluir a ficha de Porções' }))
    expect(screen.getByText('Excluir a ficha de Porções?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir ficha' }))
    expect(mocks.remove).toHaveBeenCalledWith('Porções')
  })
})
