/** @vitest-environment happy-dom */

import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
// Campos de entrada reais (banco de centavos, calendário, busca de produto) têm testes próprios.
vi.mock('@/components/crm/money-input', () => ({
  MoneyInput: ({ id, value, onChange, disabled }: { id: string; value: number | null; onChange: (value: number | null) => void; disabled?: boolean }) => (
    <input id={id} disabled={disabled} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))} />
  ),
}))
vi.mock('@/components/crm/date-picker', () => ({
  DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (day: string) => void }) => <input id={id} data-testid={id} value={value} onChange={(event) => onChange(event.target.value)} />,
}))
vi.mock('@/features/campaigns/components/wizard/purchase/RuleProductsField', () => ({
  RuleProductsField: ({ value, onChange, hint }: { value: string[]; onChange: (ids: string[]) => void; hint?: string | null }) => (
    <div>
      <button type="button" onClick={() => onChange(['64b00000000000000000e001'])}>
        Adicionar produto
      </button>
      <span>{value.length} produto(s)</span>
      {hint && <p>{hint}</p>}
    </div>
  ),
}))
vi.mock('@/features/campaigns/components/wizard/PurchaseFilters', () => ({ PurchaseFilters: () => <p>filtros de compra</p> }))
vi.mock('@/features/campaigns/components/wizard/segment/LocationFilters', () => ({ LocationFilters: () => <p>filtros de localização</p> }))
vi.mock('@/features/campaigns/components/wizard/segment/FunnelFilters', () => ({ FunnelFilters: () => <p>filtros do funil</p> }))
vi.mock('@/features/campaigns/components/wizard/segment/SellerFilter', () => ({ SellerFilter: () => <p>filtro de vendedor</p> }))
// Sem campo de lista do cliente: o grupo "Dados do cliente" (ZC-87) não aparece.
vi.mock('@/features/campaigns/hooks/useSegmentClientFields', () => ({ useSegmentClientFields: () => ({ data: [] }) }))
vi.mock('@/features/custom-fields/hooks/useCustomFields', () => ({ useCustomFieldsRealtime: vi.fn() }))

import { SegmentFilters } from '@/features/campaigns/components/wizard/SegmentFilters'
import { UnclosedQuoteFilter } from '@/features/campaigns/components/wizard/segment/UnclosedQuoteFilter'
import { AppliedFilters } from '@/features/campaigns/components/wizard/audience/AppliedFilters'
import { UnclosedQuoteFields } from '@/features/unclosed-quotes/components/UnclosedQuoteFields'
import type { UnclosedQuoteFilter as Filter } from '@/features/unclosed-quotes/schemas'

afterEach(cleanup)

function Harness({ initial, spy }: { initial: Filter; spy: (value: Filter) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <UnclosedQuoteFields
      value={value}
      onChange={(next) => {
        spy(next)
        setValue(next)
      }}
    />
  )
}

const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls.at(-1)![0] as Filter

describe('recortes da cotação não fechada (tela)', () => {
  it('mostra período, situação, motivo, produto e valor; o período começa em "Qualquer data"', () => {
    render(<Harness initial={{ periodo: null }} spy={vi.fn()} />)
    for (const label of ['Período da cotação', 'Situação', 'Motivo da perda', 'Produto cotado', 'Valor da cotação']) expect(screen.getByText(label)).toBeTruthy()
    for (const label of ['Qualquer data', 'Últimos 30 dias', 'Últimos 60 dias', 'Últimos 90 dias', 'Últimos 180 dias', 'Entre datas']) expect(screen.getByRole('button', { name: label })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Qualquer data' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Sem produto, vale qualquer um. Com produtos, entra quem cotou qualquer um deles.')).toBeTruthy()
  })

  it('atalho de período fica relativo (sem datas) e "Qualquer data" volta ao vazio', () => {
    const spy = vi.fn()
    render(<Harness initial={{ periodo: null }} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Últimos 90 dias' }))
    expect(last(spy).periodo).toEqual({ atalho: 'ultimos_90_dias', de: null, ate: null })
    expect(screen.getByRole('button', { name: 'Últimos 90 dias' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('De')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Qualquer data' }))
    expect(last(spy).periodo).toBeNull()
  })

  it('"Entre datas" abre De e Até já preenchidos; mostra o erro quando De fica depois de Até', () => {
    const spy = vi.fn()
    render(<Harness initial={{ periodo: null }} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Entre datas' }))
    expect(last(spy).periodo).toMatchObject({ atalho: null, de: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), ate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    expect(screen.getByText('De')).toBeTruthy()
    expect(screen.getByText('Até')).toBeTruthy()
    const [from] = screen.getAllByRole('textbox') as HTMLInputElement[]
    fireEvent.change(from!, { target: { value: '2999-01-01' } })
    expect(screen.getByText('De não pode ser depois de Até')).toBeTruthy()
  })

  it('motivo só vale para Perdida: só Vencida desabilita os motivos e explica; Perdida libera', () => {
    const spy = vi.fn()
    render(<Harness initial={{ periodo: null }} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Vencida' }))
    expect(last(spy).situacoes).toEqual(['vencida'])
    expect((screen.getByRole('button', { name: 'Preço acima do esperado' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Só as cotações Perdidas têm motivo: desmarque Vencida para escolher.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Perdida' }))
    expect((screen.getByRole('button', { name: 'Preço acima do esperado' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Preço acima do esperado' }))
    expect(last(spy).motivos).toEqual(['preco'])
    expect(screen.getByText('Com motivo escolhido, as cotações Vencidas ficam de fora.')).toBeTruthy()
  })

  it('regressão F1: escolher um motivo e depois deixar só Vencida solta os motivos (o filtro não fica contraditório)', () => {
    const spy = vi.fn()
    render(<Harness initial={{ periodo: null }} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Preço acima do esperado' }))
    expect(last(spy).motivos).toEqual(['preco'])
    fireEvent.click(screen.getByRole('button', { name: 'Vencida' }))
    expect(last(spy)).toEqual({ periodo: null, situacoes: ['vencida'] })
    expect(last(spy).motivos).toBeUndefined()
    // Marcar Perdida de novo libera os motivos, que voltam vazios; as duas marcadas mantêm o que for escolhido.
    fireEvent.click(screen.getByRole('button', { name: 'Perdida' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preço acima do esperado' }))
    fireEvent.click(screen.getByRole('button', { name: 'Vencida' }))
    expect(last(spy)).toMatchObject({ situacoes: ['perdida'], motivos: ['preco'] })
  })

  it('produto e faixa de valor; De maior que Até avisa; esvaziar tudo volta a { periodo: null }', () => {
    const spy = vi.fn()
    render(<Harness initial={{ periodo: null }} spy={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar produto' }))
    expect(last(spy).productIds).toEqual(['64b00000000000000000e001'])
    fireEvent.change(screen.getByLabelText('De R$'), { target: { value: '500' } })
    expect(last(spy).valor).toEqual({ de: 500, ate: null })
    fireEvent.change(screen.getByLabelText('Até R$'), { target: { value: '100' } })
    expect(screen.getByText('De não pode ser maior que Até')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('De R$'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Até R$'), { target: { value: '' } })
    expect(last(spy).valor).toBeUndefined()
  })
})

describe('grupo "Cotação não fechada" no Segmento da campanha', () => {
  it('desligado: o grupo existe, fechado, com o resumo padrão', () => {
    render(<SegmentFilters value={{}} onChange={vi.fn()} previousCampaigns={[]} />)
    const group = screen.getByRole('button', { name: /Cotação não fechada/ })
    expect(group.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('Desligado: qualquer cliente')).toBeTruthy()
  })

  it('ligar traz todos (objeto com período nulo); desligar tira o filtro; os recortes aparecem só ligado', () => {
    const onChange = vi.fn()
    const { rerender } = render(<SegmentFilters value={{ ufs: ['PR'] }} onChange={onChange} previousCampaigns={[]} />)
    fireEvent.click(screen.getByRole('button', { name: /Cotação não fechada/ }))
    expect(screen.queryByText('Período da cotação')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Só quem recebeu cotação e não fechou' }))
    expect(onChange).toHaveBeenLastCalledWith({ ufs: ['PR'], cotacaoNaoFechada: { periodo: null } })
    rerender(<SegmentFilters value={{ ufs: ['PR'], cotacaoNaoFechada: { periodo: null } }} onChange={onChange} previousCampaigns={[]} />)
    expect(screen.getByText('Período da cotação')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Só quem recebeu cotação e não fechou' }))
    expect(onChange).toHaveBeenLastCalledWith({ ufs: ['PR'], cotacaoNaoFechada: null })
  })

  it('fechado e ligado: o resumo do grupo descreve o filtro e o contador marca 1', () => {
    render(<SegmentFilters value={{ cotacaoNaoFechada: { periodo: { atalho: 'ultimos_90_dias' }, motivos: ['preco'], valor: { de: 10000, ate: null } } }} onChange={vi.fn()} previousCampaigns={[]} />)
    expect(screen.getByText('perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00')).toBeTruthy()
    expect(screen.getByLabelText('1 filtro preenchido')).toBeTruthy()
  })

  it('filtros desabilitados (campanha em revisão) não deixam ligar nem alterar', () => {
    render(<UnclosedQuoteFilter value={{ periodo: null }} onChange={vi.fn()} disabled />)
    expect((screen.getByRole('button', { name: 'Só quem recebeu cotação e não fechou' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Últimos 30 dias' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('painel do público: a linha do filtro mostra quantos clientes ele tira e o X remove', () => {
    const onRemove = vi.fn()
    render(<AppliedFilters filtros={{ cotacaoNaoFechada: { periodo: null } }} porFiltro={{ cotacaoNaoFechada: 1722 }} onRemove={onRemove} />)
    expect(screen.getByText('−1.722')).toBeTruthy()
    expect(screen.getByText('Cotação não fechada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover o filtro Cotação não fechada' }))
    expect(onRemove).toHaveBeenCalledWith('cotacaoNaoFechada')
  })
})
