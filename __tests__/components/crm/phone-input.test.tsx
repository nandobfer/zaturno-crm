/** @vitest-environment happy-dom */

import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PhoneInput } from '@/components/crm/phone-input'

function Form({ initial = '', onValue }: { initial?: string; onValue?: (value: string) => void }) {
  const form = useForm<{ celular: string }>({ defaultValues: { celular: initial } })
  const celular = useWatch({ control: form.control, name: 'celular' })
  React.useEffect(() => onValue?.(celular), [celular, onValue])
  return <PhoneInput id="p" placeholder="(41) 99999-0000" {...form.register('celular')} />
}

const input = () => document.getElementById('p') as HTMLInputElement

describe('PhoneInput (GO-DEV-831)', () => {
  it('formata o celular ao digitar e entrega o texto mascarado ao formulário (register)', () => {
    const onValue = vi.fn()
    render(<Form onValue={onValue} />)
    fireEvent.change(input(), { target: { value: '43900000001' } })
    expect(input().value).toBe('(43) 90000-0001')
    expect(onValue).toHaveBeenLastCalledWith('(43) 90000-0001')
    expect(input().getAttribute('inputmode')).toBe('tel')
  })

  it('formata o fixo e aceita colar o número já formatado', () => {
    render(<Form />)
    fireEvent.change(input(), { target: { value: '4133330000' } })
    expect(input().value).toBe('(41) 3333-0000')
    fireEvent.change(input(), { target: { value: '(43) 90000-0001' } })
    expect(input().value).toBe('(43) 90000-0001')
  })

  it('colar com o código do país tira o 55; digitar o 12º dígito no DDD 55 não tira', () => {
    render(<Form />)
    fireEvent.input(input(), { target: { value: '5543900000001' }, inputType: 'insertFromPaste' })
    expect(input().value).toBe('(43) 90000-0001')
    fireEvent.input(input(), { target: { value: '(55) 99999-00001' }, inputType: 'insertText' })
    expect(input().value).toBe('(55) 99999-0000')
  })

  it('valor carregado aparece como veio; apagar tudo deixa o campo vazio', () => {
    render(<Form initial="+55 (41) 99999-0000" />)
    expect(input().value).toBe('+55 (41) 99999-0000')
    fireEvent.change(input(), { target: { value: '' } })
    expect(input().value).toBe('')
  })
})
