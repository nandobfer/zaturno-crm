/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { Tabs, TabsPanel } from '@/components/zaturno/tabs'

afterEach(cleanup)

describe('abas do DS em controle segmentado (#186, #191)', () => {
  it('aba com erro ganha o ponto e "Com erro" para o leitor de tela, sem mudar o nome', () => {
    render(<Tabs label="Seções" items={[{ value: 'geral', label: 'Geral', hasError: true }, { value: 'perfis', label: 'Perfis' }]} />)
    const geral = screen.getByRole('tab', { name: 'Geral' })
    expect(geral.getAttribute('data-invalid-tab')).toBe('true')
    expect(document.getElementById(geral.getAttribute('aria-describedby')!)?.textContent).toBe('Com erro')
    expect(screen.getByRole('tab', { name: 'Perfis' }).hasAttribute('aria-describedby')).toBe(false)
  })

  it('troca de aba e mostra o painel dela; fullWidth divide a largura em partes iguais', () => {
    const onValueChange = vi.fn()
    render(
      <Tabs label="Seções" items={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} onValueChange={onValueChange} fullWidth>
        <TabsPanel value="a">painel A</TabsPanel>
        <TabsPanel value="b">painel B</TabsPanel>
      </Tabs>,
    )
    expect(screen.getByRole('tablist', { name: 'Seções' }).className).toContain('grid')
    expect(screen.getByRole('tabpanel').textContent).toBe('painel A')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'B' }))
    expect(onValueChange).toHaveBeenCalledWith('b')
    expect(screen.getByRole('tab', { name: 'B' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').textContent).toBe('painel B')
  })

  it('controlada: a aba só muda quando quem controla aceita (ex.: confirmação de descarte)', () => {
    render(<Tabs label="Seções" items={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="a" onValueChange={() => undefined} />)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'B' }))
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-selected')).toBe('true')
  })

  it('aba ativa preenchida com a cor da empresa (divergência do DS, ADR 0005 item 11)', () => {
    render(<Tabs label="Seções" items={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />)
    expect(screen.getByRole('tab', { name: 'A' }).className).toContain('data-[state=active]:bg-brand-bold')
  })

  // O alinhamento vertical não é verificável no happy-dom (sem layout). Medido no Chrome com a Inter e o CSS real: centro do contador,
  // do ícone e da aba coincidem, e o número fica no mesmo centro do rótulo. Aqui só se protege a estrutura que garante isso.
  it('ícone antes do rótulo; contador filho direto da aba (centralizada por `items-center`), sem alinhamento próprio', () => {
    render(<Tabs label="Seções" items={[{ value: 'a', label: 'Aulas', icon: 'tag', count: 5 }, { value: 'b', label: 'Dados', icon: 'tag' }]} />)
    const aulas = screen.getByRole('tab', { name: /Aulas/ })
    expect(aulas.firstElementChild?.tagName.toLowerCase()).toBe('svg')
    const counter = within(aulas).getByText('5').parentElement!
    expect(counter.parentElement).toBe(aulas)
    expect(aulas.classList.contains('items-center')).toBe(true)
    expect(counter.className).not.toMatch(/\bself-(start|end|baseline|stretch)\b/)
    expect(screen.getByRole('tab', { name: 'Dados' })).toBeTruthy()
  })
})
