/** @vitest-environment happy-dom */
import React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { WhatsAppNumberPicker } from '@/features/whatsapp/numbers/components/WhatsAppNumberPicker'
import type { WhatsAppNumberOptionDto } from '@/features/whatsapp/numbers/types'

afterEach(cleanup)

it('preserva o número congelado quando o único ativo restante é outro', () => {
  const a = { id: 'A', titulo: 'Comercial', ativo: true } as WhatsAppNumberOptionDto
  const b = { ...a, id: 'B', titulo: 'Suporte' }
  const onChange = vi.fn()
  const { rerender } = render(<WhatsAppNumberPicker numbers={[a, b]} value="A" disabled onChange={onChange} />)
  expect(screen.getByText('Comercial')).toBeTruthy()
  rerender(<WhatsAppNumberPicker numbers={[b]} value="A" disabled onChange={onChange} />)
  expect(screen.getByText('Número A indisponível')).toBeTruthy()
  expect(screen.queryByText('Suporte')).toBeNull()
  expect(onChange).not.toHaveBeenCalled()
  rerender(<WhatsAppNumberPicker numbers={[b]} value={null} onChange={onChange} />)
  expect(onChange).toHaveBeenCalledExactlyOnceWith('B')
})
