/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { NumberInput } from '@/components/crm/number-input'
import { REJECTED_INPUT_MESSAGE } from '@/components/crm/rejected-input-hint'

afterEach(() => cleanup())

function Field({ decimais, initial = '', onValue }: { decimais: 0 | 2; initial?: string; onValue?: (value: string) => void }) {
  const [value, setValue] = React.useState(initial)
  return (
    <NumberInput
      id="n"
      decimais={decimais}
      value={value}
      onChange={(next) => {
        onValue?.(next)
        setValue(next)
      }}
    />
  )
}

const input = () => document.getElementById('n') as HTMLInputElement

describe('NumberInput (GO-DEV-764)', () => {
  it('digitar coloca o ponto de milhar; sinal de menos e letras não entram', () => {
    render(<Field decimais={0} />)
    fireEvent.change(input(), { target: { value: '-3500x' } })
    expect(input().value).toBe('3.500')
    expect(input().getAttribute('inputmode')).toBe('numeric')
  })

  it('inteiro ignora a vírgula', () => {
    render(<Field decimais={0} />)
    fireEvent.change(input(), { target: { value: '12,5' } })
    expect(input().value).toBe('125')
  })

  it('decimal aceita vírgula e corta na segunda casa', () => {
    render(<Field decimais={2} />)
    fireEvent.change(input(), { target: { value: '1234,567' } })
    expect(input().value).toBe('1.234,56')
    expect(input().getAttribute('inputmode')).toBe('decimal')
  })

  it('colar -3,5e9 resulta em 3 no inteiro (nunca negativo nem notação científica)', () => {
    const onValue = vi.fn()
    render(<Field decimais={0} onValue={onValue} />)
    fireEvent.paste(input(), { clipboardData: { getData: () => '-3,5e9' } })
    expect(onValue).toHaveBeenLastCalledWith('3')
    expect(input().value).toBe('3')
  })

  it('apagar tudo deixa o campo vazio; valor antigo fora da regra aparece como foi gravado', () => {
    render(<Field decimais={0} initial="-3.500.000.000" />)
    expect(input().value).toBe('-3.500.000.000')
    fireEvent.change(input(), { target: { value: '' } })
    expect(input().value).toBe('')
  })
})

describe('NumberInput: aviso de caractere recusado (GO-DEV-849)', () => {
  const hint = () => screen.queryByText(REJECTED_INPUT_MESSAGE)

  it('digitar -3 mantém 3 e avisa que o sinal foi recusado; a próxima digitação válida tira o aviso', () => {
    render(<Field decimais={0} />)
    expect(hint()).toBeNull()
    fireEvent.change(input(), { target: { value: '-3' } })
    expect(input().value).toBe('3')
    expect(hint()).not.toBeNull()
    expect(screen.getByRole('status').textContent).toBe(REJECTED_INPUT_MESSAGE)
    fireEvent.change(input(), { target: { value: '35' } })
    expect(hint()).toBeNull()
  })

  it('colar -3,5e9 avisa; sair do campo tira o aviso e chama o onBlur de quem usa', () => {
    const onBlur = vi.fn()
    render(<NumberInput id="n" decimais={0} value="" onChange={vi.fn()} onBlur={onBlur} />)
    fireEvent.paste(input(), { clipboardData: { getData: () => '-3,5e9' } })
    expect(hint()).not.toBeNull()
    fireEvent.blur(input())
    expect(hint()).toBeNull()
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it('dígitos, vírgula e ponto de milhar não avisam', () => {
    render(<Field decimais={2} />)
    fireEvent.change(input(), { target: { value: '1.234,5' } })
    fireEvent.paste(input(), { clipboardData: { getData: () => '1.234,56' } })
    expect(hint()).toBeNull()
  })
})
