/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { InterestFlames } from '@/components/crm/interest-flames'

const flames = () => screen.getAllByRole('button', { name: /Definir interesse/ })
const lit = (button: HTMLElement) => button.querySelector('svg')!.getAttribute('class')!.includes('text-accent-orange')

afterEach(() => cleanup())

describe('InterestFlames', () => {
  it('somente leitura: imagem com o nível e o significado, sem botões', () => {
    render(<InterestFlames value={3} />)
    expect(screen.getByRole('img', { name: 'Interesse 3 de 5: informou necessidade' })).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('clique define o nível; clicar na chama do nível atual baixa um', () => {
    const onChange = vi.fn()
    const { rerender } = render(<InterestFlames value={0} onChange={onChange} />)
    fireEvent.click(flames()[2]!)
    expect(onChange).toHaveBeenLastCalledWith(3)
    rerender(<InterestFlames value={3} onChange={onChange} />)
    fireEvent.click(flames()[2]!)
    expect(onChange).toHaveBeenLastCalledWith(2)
  })

  it('passar o mouse acende a prévia até a chama e sair restaura o valor', () => {
    render(<InterestFlames value={1} onChange={vi.fn()} />)
    fireEvent.mouseEnter(flames()[3]!)
    expect(flames().map(lit)).toEqual([true, true, true, true, false])
    fireEvent.mouseLeave(screen.getByRole('group'))
    expect(flames().map(lit)).toEqual([true, false, false, false, false])
  })

  it('tamanho md é maior que o padrão e desabilitado não altera nem mostra prévia', () => {
    const onChange = vi.fn()
    render(<InterestFlames value={2} onChange={onChange} size="md" disabled />)
    expect(flames()[0]!.querySelector('svg')!.getAttribute('class')).toContain('h-5 w-5')
    fireEvent.mouseEnter(flames()[4]!)
    expect(flames().map(lit)).toEqual([true, true, false, false, false])
    expect((flames()[4] as HTMLButtonElement).disabled).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })
})
