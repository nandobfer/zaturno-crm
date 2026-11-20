/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { MoneyInput } from '@/components/crm/money-input'
import { REJECTED_INPUT_MESSAGE } from '@/components/crm/rejected-input-hint'

afterEach(() => cleanup())

function Money({ initial = 0, onValue, decimals }: { initial?: number; onValue?: (value: number) => void; decimals?: number }) {
  const [value, setValue] = useState(initial)
  return (
    <MoneyInput
      aria-label="Preço"
      decimals={decimals}
      value={value}
      onChange={(next) => {
        onValue?.(next)
        setValue(next)
      }}
    />
  )
}

function setup(initial = 0, decimals?: number) {
  const onValue = vi.fn()
  render(<Money initial={initial} onValue={onValue} decimals={decimals} />)
  const input = screen.getByLabelText('Preço') as HTMLInputElement
  return { input, onValue }
}

const type = (input: HTMLInputElement, keys: string) => {
  for (const key of keys) fireEvent.keyDown(input, { key })
}

describe('MoneyInput: selecionar e substituir', () => {
  it('ao entrar no campo, o valor inteiro vem selecionado', () => {
    const { input } = setup(4363.9)
    act(() => input.focus())
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
  })

  it('critério 1: com R$ 4.363,90 selecionado, digitar 1 mostra 0,01 (não 43.639,01)', () => {
    const { input, onValue } = setup(4363.9)
    act(() => input.focus())
    input.setSelectionRange(0, input.value.length)
    type(input, '1')
    expect(input.value).toBe('0,01')
    expect(onValue).toHaveBeenLastCalledWith(0.01)
  })

  it('critério 2: entrar com Tab e digitar 5 mostra 0,05', () => {
    const { input } = setup(12.34)
    act(() => input.focus())
    type(input, '5')
    expect(input.value).toBe('0,05')
  })

  it('critério 3: clicar no campo e digitar 1, 0, 0, 0, 0 mostra 100,00', () => {
    const { input } = setup(0)
    fireEvent.mouseDown(input)
    act(() => input.focus())
    expect(fireEvent.mouseUp(input)).toBe(false)
    type(input, '10000')
    expect(input.value).toBe('100,00')
  })

  it('com o campo já focado, o clique posiciona o cursor (mouseup não é bloqueado)', () => {
    const { input } = setup(10)
    act(() => input.focus())
    fireEvent.mouseDown(input)
    expect(fireEvent.mouseUp(input)).toBe(true)
  })

  it('editar no meio troca só a parte selecionada e mantém o cursor no lugar', () => {
    const { input } = setup(4363.9)
    act(() => input.focus())
    input.setSelectionRange(3, 4)
    type(input, '9')
    expect(input.value).toBe('4.393,90')
    expect(input.selectionStart).toBe(4)
    expect(input.selectionEnd).toBe(4)
  })

  it('letras e sinais são ignorados; atalhos e setas seguem para o navegador', () => {
    const { input, onValue } = setup(10)
    act(() => input.focus())
    expect(fireEvent.keyDown(input, { key: 'a' })).toBe(false)
    expect(fireEvent.keyDown(input, { key: '-' })).toBe(false)
    expect(fireEvent.keyDown(input, { key: 'a', ctrlKey: true })).toBe(true)
    expect(fireEvent.keyDown(input, { key: 'ArrowLeft' })).toBe(true)
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true)
    expect(onValue).not.toHaveBeenCalled()
    expect(input.value).toBe('10,00')
  })
})

describe('MoneyInput: colar e apagar', () => {
  it.each(['4363.90', '4363,90', '4.363,90', 'R$ 4.363,90'])('critério 4: colar "%s" sobre o valor mostra 4.363,90', (pasted) => {
    const { input } = setup(1.5)
    act(() => input.focus())
    fireEvent.paste(input, { clipboardData: { getData: () => pasted } })
    expect(input.value).toBe('4.363,90')
  })

  it('colar texto sem número não muda o valor', () => {
    const { input, onValue } = setup(1.5)
    act(() => input.focus())
    fireEvent.paste(input, { clipboardData: { getData: () => 'abc' } })
    expect(onValue).not.toHaveBeenCalled()
    expect(input.value).toBe('1,50')
  })

  it('critério 5: selecionar tudo e apertar Backspace ou Delete mostra 0,00', () => {
    const { input } = setup(4363.9)
    act(() => input.focus())
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(input.value).toBe('0,00')
    fireEvent.change(input, { target: { value: '12,34' } })
    act(() => input.focus())
    input.setSelectionRange(0, input.value.length)
    fireEvent.keyDown(input, { key: 'Delete' })
    expect(input.value).toBe('0,00')
  })

  it('o onChange nativo (teclado virtual) continua com a digitação bancária', () => {
    const { input, onValue } = setup(0)
    fireEvent.change(input, { target: { value: '0,001' } })
    expect(onValue).toHaveBeenLastCalledWith(0.01)
    expect(input.value).toBe('0,01')
  })

  it('sem casas decimais (meta de quantidade), digitar sobre a seleção substitui', () => {
    const { input } = setup(250, 0)
    act(() => input.focus())
    type(input, '7')
    expect(input.value).toBe('7')
  })

  it('campo desabilitado não é editado', () => {
    render(<MoneyInput aria-label="Bloqueado" value={10} onChange={vi.fn()} disabled />)
    const input = screen.getByLabelText('Bloqueado') as HTMLInputElement
    expect(fireEvent.keyDown(input, { key: '1' })).toBe(true)
    expect(input.value).toBe('10,00')
  })
})

function OptionalMoney({ initial = null, onValue }: { initial?: number | null; onValue?: (value: number | null) => void }) {
  const [value, setValue] = useState<number | null>(initial)
  return (
    <MoneyInput
      aria-label="Opcional"
      allowEmpty
      min={1}
      value={value}
      onChange={(next) => {
        onValue?.(next)
        setValue(next)
      }}
    />
  )
}

function setupOptional(initial: number | null = null) {
  const onValue = vi.fn()
  render(<OptionalMoney initial={initial} onValue={onValue} />)
  const input = screen.getByLabelText('Opcional') as HTMLInputElement
  return { input, onValue }
}

describe('MoneyInput: allowEmpty (vazio ≠ 0)', () => {
  it('sem a prop, null aparece 0,00 e apagar tudo devolve 0 (comportamento de sempre)', () => {
    const onValue = vi.fn()
    render(<MoneyInput aria-label="Padrão" value={null} onChange={onValue} />)
    const input = screen.getByLabelText('Padrão') as HTMLInputElement
    expect(input.value).toBe('0,00')
    fireEvent.change(input, { target: { value: '' } })
    expect(onValue).toHaveBeenLastCalledWith(0)
  })

  it('null aparece vazio e o campo vazio não é marcado como abaixo do mínimo', () => {
    const { input } = setupOptional(null)
    expect(input.value).toBe('')
    expect(input.hasAttribute('aria-invalid')).toBe(false)
  })

  it('apagar tudo com Backspace ou Delete devolve null e deixa o campo vazio', () => {
    const { input, onValue } = setupOptional(12.34)
    act(() => input.focus())
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onValue).toHaveBeenLastCalledWith(null)
    expect(input.value).toBe('')
  })

  it('a partir do vazio, digitar 1 mostra 0,01 e digitar 0 é 0 (não vazio)', () => {
    const { input, onValue } = setupOptional(null)
    act(() => input.focus())
    type(input, '0')
    expect(onValue).toHaveBeenLastCalledWith(0)
    expect(input.value).toBe('0,00')
    input.setSelectionRange(0, input.value.length)
    type(input, '1')
    expect(input.value).toBe('0,01')
  })

  it('colar texto sem número sobre tudo selecionado esvazia; o onChange nativo sem dígitos também', () => {
    const { input, onValue } = setupOptional(5)
    act(() => input.focus())
    fireEvent.paste(input, { clipboardData: { getData: () => 'abc' } })
    expect(onValue).toHaveBeenLastCalledWith(null)
    fireEvent.change(input, { target: { value: '7' } })
    expect(onValue).toHaveBeenLastCalledWith(0.07)
    fireEvent.change(input, { target: { value: '' } })
    expect(onValue).toHaveBeenLastCalledWith(null)
  })
})

describe('MoneyInput: aviso de caractere recusado (GO-DEV-849)', () => {
  const hint = () => screen.queryByText(REJECTED_INPUT_MESSAGE)

  it('digitar -500abc mostra 5,00 e avisa que sinal e letras foram recusados', () => {
    const { input, onValue } = setupOptional(null)
    act(() => input.focus())
    type(input, '-500abc')
    expect(onValue).toHaveBeenLastCalledWith(5)
    expect(input.value).toBe('5,00')
    expect(hint()).not.toBeNull()
  })

  it('a próxima tecla válida tira o aviso; vírgula, ponto, setas e atalhos não avisam', () => {
    const { input } = setup(10)
    act(() => input.focus())
    type(input, '-')
    expect(hint()).not.toBeNull()
    type(input, '1')
    expect(hint()).toBeNull()
    type(input, ',.')
    fireEvent.keyDown(input, { key: 'ArrowLeft' })
    fireEvent.keyDown(input, { key: 'v', ctrlKey: true })
    expect(hint()).toBeNull()
  })

  it('colar -500abc avisa e lê 500,00; colar "R$ 4.363,90" não avisa', () => {
    const { input } = setup(0)
    act(() => input.focus())
    fireEvent.paste(input, { clipboardData: { getData: () => '-500abc' } })
    expect(input.value).toBe('500,00')
    expect(hint()).not.toBeNull()
    input.setSelectionRange(0, input.value.length)
    fireEvent.paste(input, { clipboardData: { getData: () => 'R$ 4.363,90' } })
    expect(hint()).toBeNull()
  })

  it('onChange nativo com letra avisa; sair do campo tira o aviso e chama o onBlur de quem usa', () => {
    const onBlur = vi.fn()
    render(<MoneyInput aria-label="Valor" value={0} onChange={vi.fn()} onBlur={onBlur} />)
    const input = screen.getByLabelText('Valor') as HTMLInputElement
    fireEvent.change(input, { target: { value: '0,00x' } })
    expect(hint()).not.toBeNull()
    fireEvent.blur(input)
    expect(hint()).toBeNull()
    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
