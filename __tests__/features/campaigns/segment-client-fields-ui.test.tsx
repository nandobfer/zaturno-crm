/** @vitest-environment happy-dom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ fields: [] as Array<{ chave: string; rotulo: string; tipo: 'lista' | 'lista_multipla'; opcoes: string[] }> }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useCustomFieldsRealtime: vi.fn() }))
vi.mock('@/features/campaigns/hooks/useSegmentClientFields', () => ({ useSegmentClientFields: () => ({ data: mocks.fields }) }))
// Os demais grupos do segmento não importam aqui.
vi.mock('@/features/campaigns/components/wizard/PurchaseFilters', () => ({ PurchaseFilters: () => null }))
vi.mock('@/features/campaigns/components/wizard/segment/FunnelFilters', () => ({ FunnelFilters: () => null }))
vi.mock('@/features/campaigns/components/wizard/segment/LocationFilters', () => ({ LocationFilters: () => null }))
vi.mock('@/features/campaigns/components/wizard/segment/SellerFilter', () => ({ SellerFilter: () => null }))
vi.mock('@/features/campaigns/components/wizard/segment/UnclosedQuoteFilter', () => ({ UnclosedQuoteFilter: () => null }))
vi.mock('@/features/classificador/components/campaign/ClassificadorSegmentFilters', () => ({ ClassificadorSegmentFilters: () => null }))

import { SegmentFilters } from '@/features/campaigns/components/wizard/SegmentFilters'
import { ClientFieldFilters } from '@/features/campaigns/components/wizard/segment/ClientFieldFilters'
import { AppliedFilters } from '@/features/campaigns/components/wizard/audience/AppliedFilters'

const CATEGORIA = { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista' as const, opcoes: ['Varejo', 'Atacado'] }
const PORTE = { chave: 'porte', rotulo: 'Porte', tipo: 'lista_multipla' as const, opcoes: ['Pequeno', 'Grande'] }

beforeEach(() => {
  mocks.fields = [CATEGORIA, PORTE]
})
afterEach(cleanup)

describe('grupo "Dados do cliente" do segmento (ZC-87)', () => {
  it('aparece com campo de lista elegível e some sem campo e sem filtro gravado', () => {
    const { rerender } = render(<SegmentFilters value={{}} onChange={vi.fn()} previousCampaigns={[]} />)
    expect(screen.getByText('Dados do cliente')).toBeTruthy()
    expect(screen.getByText('Qualquer categoria e dado do cliente')).toBeTruthy()
    mocks.fields = []
    rerender(<SegmentFilters value={{ etapas: ['lead'] }} onChange={vi.fn()} previousCampaigns={[]} />)
    expect(screen.queryByText('Dados do cliente')).toBeNull()
    // Com o filtro gravado o grupo volta, para o filtro poder ser removido.
    rerender(<SegmentFilters value={{ camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] }} onChange={vi.fn()} previousCampaigns={[]} />)
    expect(screen.getByText('Dados do cliente')).toBeTruthy()
  })

  it('um seletor por campo; marcar uma opção grava camposCliente sem mexer nos demais campos', () => {
    const onChange = vi.fn()
    render(<ClientFieldFilters value={{ camposCliente: [{ chave: 'porte', valores: ['Grande'] }] }} onChange={onChange} fields={mocks.fields} />)
    expect(screen.getByRole('group', { name: 'Categoria' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Porte' })).toBeTruthy()
    fireEvent.click(screen.getByRole('group', { name: 'Categoria' }).querySelector('button')!)
    fireEvent.click(screen.getByText('Atacado'))
    expect(onChange).toHaveBeenCalledWith({ camposCliente: [{ chave: 'porte', valores: ['Grande'] }, { chave: 'categoria', valores: ['Atacado'] }] })
  })

  it('filtro gravado de campo que não aparece mais é mostrado e pode ser removido; em leitura, só o texto', () => {
    const onChange = vi.fn()
    const value = { camposCliente: [{ chave: 'arquivado', valores: ['X', 'Y'] }] }
    const { rerender } = render(<ClientFieldFilters value={value} onChange={onChange} fields={mocks.fields} />)
    expect(screen.getByText(/X, Y · campo fora da lista de filtros/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    expect(onChange).toHaveBeenCalledWith({ camposCliente: undefined })
    rerender(<ClientFieldFilters value={{ camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] }} onChange={onChange} fields={mocks.fields} disabled />)
    expect(screen.getByRole('group', { name: 'Categoria' }).textContent).toBe('Varejo')
    expect(screen.queryByRole('button', { name: 'Remover' })).toBeNull()
  })

  it('o painel mostra uma linha por campo com o nome do campo e o X tira aquele campo', () => {
    const onRemove = vi.fn()
    render(<AppliedFilters filtros={{ camposCliente: [{ chave: 'categoria', valores: ['Varejo'] }] }} porFiltro={{ 'camposCliente:categoria': 310 }} names={{ clientFieldLabel: () => 'Categoria' }} onRemove={onRemove} />)
    expect(screen.getByText('−310')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover o filtro Categoria' }))
    expect(onRemove).toHaveBeenCalledWith('camposCliente:categoria')
  })
})
