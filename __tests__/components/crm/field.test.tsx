/** @vitest-environment happy-dom */

import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { Field } from '@/components/crm/field'
import { Input } from '@/components/ui/input'

afterEach(() => cleanup())

function NameField() {
  const [value, setValue] = useState('')
  const error = value.trim().length < 2 ? 'Informe ao menos 2 caracteres' : undefined
  return (
    <Field id="razao" label="Razão social" error={error}>
      <Input id="razao" value={value} onChange={(event) => setValue(event.target.value)} />
    </Field>
  )
}

describe('Field — padrão único de erro (#76)', () => {
  it('marca o controle como inválido e liga a mensagem ao rótulo do campo', () => {
    render(<NameField />)
    const input = screen.getByLabelText('Razão social')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    const message = screen.getByText('Informe ao menos 2 caracteres')
    expect(message.getAttribute('role')).toBe('alert')
    expect(input.getAttribute('aria-describedby')).toBe(message.id)
    // Borda vermelha: os controles base pintam a borda quando `aria-invalid`.
    expect(input.className).toContain('aria-invalid:border-danger')
  })

  it('corrigir o campo remove o erro na hora', () => {
    render(<NameField />)
    const input = screen.getByLabelText('Razão social')
    fireEvent.change(input, { target: { value: 'Transportes Exemplo' } })
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    expect(input.hasAttribute('aria-describedby')).toBe(false)
    expect(screen.queryByText('Informe ao menos 2 caracteres')).toBeNull()
  })

  it('só o controle do rótulo herda o erro; o próprio controle soma a sua descrição', () => {
    render(
      <Field id="sku" label="SKU" error="Já existe um produto com o SKU QA-0001" hint="Código do produto">
        <Input id="sku" aria-describedby="sku-extra" aria-invalid={false} />
        <Input id="busca" aria-label="Buscar" />
      </Field>,
    )
    const sku = screen.getByLabelText('SKU')
    expect(sku.getAttribute('aria-invalid')).toBe('true')
    expect(sku.getAttribute('aria-describedby')).toBe('sku-extra sku-erro')
    // A dica some enquanto há erro.
    expect(screen.queryByText('Código do produto')).toBeNull()
    expect(screen.getByLabelText('Buscar').hasAttribute('aria-invalid')).toBe(false)
  })

  it('sem erro, a dica descreve o campo', () => {
    render(
      <Field id="preco" label="Preço" hint="Preço por UF na aba Preços.">
        <Input id="preco" />
      </Field>,
    )
    expect(screen.getByLabelText('Preço').getAttribute('aria-describedby')).toBe('preco-dica')
  })
})
