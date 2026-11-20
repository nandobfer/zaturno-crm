/** @vitest-environment happy-dom */

import React, { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))

import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ImageDropzone } from '@/components/ui/image-dropzone'
import { MoneyInput } from '@/components/crm/money-input'
import { StatusBadge } from '@/components/crm/status-badge'

afterEach(() => cleanup())

function Money({ min }: { min?: number }) {
  const [value, setValue] = useState(100)
  return <MoneyInput aria-label="Preço" value={value} onChange={setValue} min={min} minMessage="O preço mínimo de Pneu é R$ 90,00." />
}

describe('extensões dos componentes base (cotações e propostas)', () => {
  it('ConfirmDialog: lista os itens afetados, confirma e volta sem confirmar', () => {
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Cancelar a cotação?" description="Propostas ligadas serão canceladas." items={['Proposta nº 000123 v1']} confirmLabel="Cancelar cotação" variant="destructive" onConfirm={onConfirm} />)
    expect(screen.getByText('Proposta nº 000123 v1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar cotação' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('ConfirmDialog: enquanto pendente, os botões ficam desabilitados', () => {
    render(<ConfirmDialog open onOpenChange={vi.fn()} title="Excluir?" confirmLabel="Excluir modelo" pending onConfirm={vi.fn()} />)
    expect((screen.getByRole('button', { name: /Excluir modelo/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Voltar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('MoneyInput com mínimo: mostra o piso e marca abaixo dele; sem mínimo, nada muda', () => {
    const { unmount } = render(<Money min={90} />)
    expect(screen.getByText('Mínimo R$ 90,00')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Preço'), { target: { value: '80,00' } })
    expect(screen.getByRole('alert').textContent).toBe('O preço mínimo de Pneu é R$ 90,00.')
    expect(screen.getByLabelText('Preço').getAttribute('aria-invalid')).toBe('true')
    unmount()
    render(<Money />)
    expect(screen.queryByText(/Mínimo/)).toBeNull()
    expect(screen.getByLabelText('Preço').hasAttribute('aria-invalid')).toBe(false)
  })

  it('StatusBadge: cada tom tem a sua cor', () => {
    render(
      <>
        <StatusBadge tone="success">Aceita</StatusBadge>
        <StatusBadge tone="danger">Vencida</StatusBadge>
      </>,
    )
    expect(screen.getByText('Aceita').className).toContain('bg-success')
    expect(screen.getByText('Vencida').className).toContain('bg-danger')
  })

  it('ImageDropzone: remover a imagem pede confirmação', () => {
    const onRemove = vi.fn()
    render(<ImageDropzone imageUrl="https://s3/imagem.png" pendingFile={null} onSelect={vi.fn()} onRemove={onRemove} accept={{ 'image/png': 'png' }} maxBytes={1024} hint="PNG até 1 KB" rejectMessage="Formato inválido" label="Imagem do topo" />)
    fireEvent.click(screen.getByRole('button', { name: /Remover imagem/ }))
    expect(onRemove).not.toHaveBeenCalled()
    expect(screen.getByText('Remover a imagem?')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover imagem' }).at(-1)!)
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('ImageDropzone: com imagem mostra o lápis de "Trocar imagem"; sem imagem, não', () => {
    const props = { pendingFile: null, onSelect: vi.fn(), onRemove: vi.fn(), accept: { 'image/png': 'png' }, maxBytes: 1024, hint: 'PNG até 1 KB', rejectMessage: 'Formato inválido', label: 'Foto' }
    const { rerender } = render(<ImageDropzone {...props} imageUrl="https://s3/foto.png" />)
    expect(screen.getByText('Trocar imagem')).toBeTruthy()
    rerender(<ImageDropzone {...props} imageUrl={null} />)
    expect(screen.queryByText('Trocar imagem')).toBeNull()
  })
})
