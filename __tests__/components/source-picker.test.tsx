/** @vitest-environment happy-dom */

import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Package, Type, UserRound } from 'lucide-react'
import { framerMotionMock } from '../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { currentSourceLabel, filterSourceEntries, flattenSourceOptions, searchSources, SourcePicker, type SourceOptions, type SourcePick, type SourcePickerVariant } from '@/components/ui/source-picker'

const OPTIONS: SourceOptions = {
  produto: { label: 'Produto', icon: Package, fields: { sku: 'SKU', nome: 'Nome do produto' } },
  vendedor: { label: 'Vendedor', icon: UserRound, fields: { nome: 'Nome do vendedor', regiao: 'Região' } },
  fixo: { label: 'Valor fixo', icon: Type },
}

function Harness({ variant, initial, onPick = vi.fn(), disabled }: { variant?: SourcePickerVariant; initial?: SourcePick; onPick?: (source: SourcePick) => void; disabled?: boolean }) {
  const [value, setValue] = useState<SourcePick | undefined>(initial)
  return (
    <SourcePicker
      options={OPTIONS}
      label="Campo"
      variant={variant}
      value={value}
      disabled={disabled}
      onPick={(source) => {
        onPick(source)
        setValue(source)
      }}
    />
  )
}

const addButton = () => screen.getByRole('button', { name: 'Adicionar origem' })

afterEach(() => cleanup())

describe('source-options', () => {
  it('achata as opções na ordem das chaves; origem sem campos vira item único', () => {
    expect(flattenSourceOptions(OPTIONS).map((entry) => [entry.key, entry.label])).toEqual([
      ['produto.sku', 'Produto · SKU'],
      ['produto.nome', 'Produto · Nome do produto'],
      ['vendedor.nome', 'Vendedor · Nome do vendedor'],
      ['vendedor.regiao', 'Vendedor · Região'],
      ['fixo', 'Valor fixo'],
    ])
  })

  it('rótulo atual: com campo, sem campo e origem desconhecida', () => {
    expect(currentSourceLabel(OPTIONS, { tipo: 'vendedor', campo: 'regiao' })).toBe('Vendedor · Região')
    expect(currentSourceLabel(OPTIONS, { tipo: 'fixo' })).toBe('Valor fixo')
    expect(currentSourceLabel(OPTIONS, { tipo: 'outro' })).toBeNull()
    expect(currentSourceLabel(OPTIONS, undefined)).toBeNull()
  })

  it('busca sem acento/caixa nas origens, nos campos e nas opções finais', () => {
    const result = searchSources(OPTIONS, 'REGIAO', null)
    expect(result.origins).toEqual([])
    expect(result.fieldHits).toEqual([{ tipo: 'vendedor', campo: 'regiao', fieldLabel: 'Região' }])
    expect(searchSources(OPTIONS, 'xyz', 'produto').empty).toBe(true)
    expect(filterSourceEntries(flattenSourceOptions(OPTIONS), 'nome').map((entry) => entry.key)).toEqual(['produto.nome', 'vendedor.nome'])
  })
})

describe('SourcePicker genérico', () => {
  it('padrão: cards na ordem das chaves; origem → campo; origem sem campos escolhe direto', () => {
    const onPick = vi.fn()
    render(<Harness onPick={onPick} />)
    const trigger = () => screen.getByRole('button', { name: /^Origem de Campo/ })
    expect(trigger().textContent).toContain('Escolher origem')
    fireEvent.click(trigger())
    expect(within(screen.getByRole('group', { name: 'Origens' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Produto', 'Vendedor', 'Valor fixo'])
    fireEvent.click(screen.getByRole('button', { name: 'Produto' }))
    fireEvent.click(screen.getByRole('button', { name: 'SKU' }))
    expect(onPick).toHaveBeenCalledWith({ tipo: 'produto', campo: 'sku' })
    expect(trigger().textContent).toContain('Produto · SKU')

    fireEvent.click(trigger())
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para origens' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valor fixo' }))
    expect(onPick).toHaveBeenLastCalledWith({ tipo: 'fixo' })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('completa: só o "+"; abre o painel completo, escolhe e fecha sem mostrar valor nem destacar', () => {
    const onPick = vi.fn()
    render(<Harness variant="completa" onPick={onPick} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(addButton().textContent).toBe('')
    expect(screen.queryByTestId('source-panel')).toBeNull()

    fireEvent.click(addButton())
    expect(addButton().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Buscar origem' }))
    fireEvent.click(screen.getByRole('button', { name: 'Vendedor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Região' }))
    expect(onPick).toHaveBeenCalledWith({ tipo: 'vendedor', campo: 'regiao' })
    expect(screen.queryByTestId('source-panel')).toBeNull()
    expect(addButton().textContent).toBe('')

    fireEvent.click(addButton())
    expect(screen.getByRole('group', { name: 'Origens' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vendedor' }))
    expect(screen.getByRole('button', { name: 'Região' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Região' }), { key: 'Escape' })
    expect(screen.queryByTestId('source-panel')).toBeNull()
    expect(document.activeElement).toBe(addButton())
  })

  it('reduzida: só o "+"; busca entre todas as opções finais e Enter escolhe o único resultado', () => {
    const onPick = vi.fn()
    render(<Harness variant="reduzida" onPick={onPick} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(addButton())
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Produto · SKU', 'Produto · Nome do produto', 'Vendedor · Nome do vendedor', 'Vendedor · Região', 'Valor fixo'])

    const search = screen.getByLabelText('Buscar origem')
    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('Nenhuma origem encontrada')).toBeTruthy()
    fireEvent.change(search, { target: { value: 'regiao' } })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Vendedor · Região'])
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith({ tipo: 'vendedor', campo: 'regiao' })
    expect(screen.queryByLabelText('Buscar origem')).toBeNull()
  })

  it('reduzida: origem sem campos é escolhida sem `campo`', () => {
    const onPick = vi.fn()
    render(<Harness variant="reduzida" onPick={onPick} />)
    fireEvent.click(addButton())
    fireEvent.click(screen.getByRole('option', { name: 'Valor fixo' }))
    expect(onPick).toHaveBeenCalledWith({ tipo: 'fixo' })
  })

  it.each<SourcePickerVariant>(['padrao', 'completa', 'reduzida'])('desabilitado (%s) não abre', (variant) => {
    render(<Harness variant={variant} disabled />)
    const trigger = screen.getAllByRole('button')[0]!
    expect(trigger.hasAttribute('disabled')).toBe(true)
    fireEvent.click(trigger)
    expect(screen.queryByTestId('source-panel')).toBeNull()
    expect(screen.queryByLabelText('Buscar origem')).toBeNull()
  })
})
