/** @vitest-environment happy-dom */

import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SegmentedField } from '@/features/integrations/components/SegmentedField'
import type { PublicFieldDef } from '@/lib/integrations/catalog'

const FIELD = {
  key: 'perfilNoBalao',
  label: 'Perfil no balão da mensagem',
  description: 'Onde o balão mostra "Nome · Perfil" de quem enviou',
  kind: 'segmented',
  options: [
    { value: 'outros', label: 'Só de quem não é o responsável' },
    { value: 'todos', label: 'Em todas as mensagens de pessoas' },
  ],
  defaultValue: 'outros',
  required: true,
} as PublicFieldDef

describe('SegmentedField — rótulos longos no celular (ZC-57)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('mostra os rótulos inteiros numa linha só, rolando dentro do campo em vez de estourar a caixa', () => {
    render(<SegmentedField field={FIELD} value="" onChange={vi.fn()} />)
    const group = screen.getByRole('radiogroup', { name: /Perfil no balão da mensagem/ })
    expect(group.classList.contains('overflow-x-auto')).toBe(true)
    expect(group.parentElement!.classList.contains('min-w-0')).toBe(true)
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio.classList.contains('min-w-max')).toBe(true)
      expect(radio.classList.contains('whitespace-nowrap')).toBe(true)
    }
    expect(screen.getByRole('radio', { name: 'Só de quem não é o responsável' }).getAttribute('aria-checked')).toBe('true')
  })

  it('avisa com o degradê quando há opção escondida à direita', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(520)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
    const { container } = render(<SegmentedField field={FIELD} value="outros" onChange={vi.fn()} />)
    expect(container.querySelector('[data-edge="end"]')).toBeTruthy()
  })

  it('trocar de opção continua funcionando', () => {
    const onChange = vi.fn()
    render(<SegmentedField field={FIELD} value="outros" onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Em todas as mensagens de pessoas' }))
    expect(onChange).toHaveBeenCalledWith('todos')
  })
})
