/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { ReadyAudiences } from '@/features/campaigns/components/wizard/segment/ReadyAudiences'
import { AppliedFilters } from '@/features/campaigns/components/wizard/audience/AppliedFilters'
import { NoPurchaseWarning } from '@/features/campaigns/components/wizard/segment/NoPurchaseWarning'
import type { ReadyAudienceDto } from '@/features/audience-presets/types'

afterEach(cleanup)

const items: ReadyAudienceDto[] = [
  { id: 'p1', nome: 'Reativar inativos', descricao: 'Clientes inativos pela regra do cadastro', icone: 'rotate-ccw', filtros: { situacaoCompra: ['inativo'] }, clientes: 600 },
  { id: 'p2', nome: 'Maiores clientes', descricao: 'Faturamento acima de R$ 100 mil', icone: 'trophy', filtros: { faturamento12m: { de: 100_000, ate: null } }, clientes: 1 },
]

describe('públicos prontos na etapa Segmento (#197)', () => {
  it('cartões com nome, descrição e contagem; clicar aplica; clicar de novo no marcado desfaz', () => {
    const onApply = vi.fn()
    const onClear = vi.fn()
    const { rerender } = render(<ReadyAudiences items={items} loading={false} selectedId={null} onApply={onApply} onClear={onClear} />)
    expect(screen.getByText('Um clique aplica os filtros. Você pode ajustar depois.')).toBeTruthy()
    expect(screen.getByText('600 clientes')).toBeTruthy()
    expect(screen.getByText('1 cliente')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Reativar inativos/ }))
    expect(onApply).toHaveBeenCalledWith(items[0])
    rerender(<ReadyAudiences items={items} loading={false} selectedId="p1" selectedName="Reativar inativos" onApply={onApply} onClear={onClear} />)
    expect(screen.getByRole('button', { name: /Reativar inativos/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('status').textContent).toContain('Público pronto Reativar inativos aplicado. Ajuste os filtros abaixo se precisar.')
    fireEvent.click(screen.getByRole('button', { name: /Reativar inativos/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Começar do zero' }))
    expect(onClear).toHaveBeenCalledTimes(2)
  })

  it('selecionar não muda o tamanho do cartão: borda de 1px (seleção por contorno interno) e altura do ✓ reservada', () => {
    const items = [{ id: 'p1', nome: 'Reativar inativos', descricao: 'Sem compra há 6 meses', icone: 'users', clientes: 120 }] as never
    render(<ReadyAudiences items={items} loading={false} selectedId="p1" selectedName="Reativar inativos" onApply={vi.fn()} onClear={vi.fn()} />)
    const card = screen.getByRole('button', { name: /Reativar inativos/ })
    expect(card.className).not.toContain('border-2')
    expect(card.firstElementChild?.className).toContain('h-6')
  })

  it('sem nenhum público disponível a seção não aparece', () => {
    const { container } = render(<ReadyAudiences items={[]} loading={false} selectedId={null} onApply={vi.fn()} onClear={vi.fn()} />)
    expect(container.textContent).toBe('')
  })
})

describe('painel do público: filtros aplicados (#197)', () => {
  it('uma linha por filtro com quantos tira e o X; sem filtros, a base toda', () => {
    const onRemove = vi.fn()
    const { rerender } = render(<AppliedFilters filtros={{ situacaoCompra: ['inativo'], ufs: ['PR'] }} porFiltro={{ situacaoCompra: 1722 }} onRemove={onRemove} />)
    expect(screen.getByText('−1.722')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover o filtro UF' }))
    expect(onRemove).toHaveBeenCalledWith('ufs')
    rerender(<AppliedFilters filtros={{}} onRemove={onRemove} />)
    expect(screen.getByText('Nenhum filtro: entra toda a base das filiais escolhidas.')).toBeTruthy()
  })

  it('aviso de "Sem compra registrada" com filtro que exige compra, com o atalho para tirar a opção', () => {
    const onRemove = vi.fn()
    render(<NoPurchaseWarning filtros={{ situacaoCompra: ['sem_compra', 'inativo'], faturamento12m: { de: 10_000, ate: null } }} onRemove={onRemove} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tirar “Sem compra registrada”' }))
    expect(onRemove).toHaveBeenCalled()
  })
})
