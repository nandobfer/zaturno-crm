/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from '@/components/ui/button'
import { MetaConnectButton } from '@/features/settings/components/whatsapp/embedded-signup/MetaConnectButton'

/**
 * Botão "Conectar com a Meta" (ZC-83): mesmo tamanho do `Button size="sm"` do vizinho "Cadastrar manualmente", logo da
 * Meta antes do texto, azul da Meta e `title` alcançável quando desabilitado.
 */

afterEach(cleanup)

const classesOf = (el: HTMLElement) => Array.from(el.classList)

describe('MetaConnectButton', () => {
  it('nome acessível "Conectar com a Meta" com a logo decorativa antes do texto', () => {
    render(<MetaConnectButton />)
    const button = screen.getByRole('button', { name: 'Conectar com a Meta' })
    const svg = button.firstElementChild
    expect(svg?.tagName.toLowerCase()).toBe('svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(button.getAttribute('type')).toBe('button')
  })

  it('por padrão tem o tamanho sm do CRM (h-8, px-3, text-xs), sem o visual antigo', () => {
    render(<MetaConnectButton />)
    const classes = classesOf(screen.getByRole('button'))
    expect(classes).toEqual(expect.arrayContaining(['h-8', 'px-3', 'text-xs', 'rounded-md', 'font-medium', 'bg-[#0064E0]', 'text-white']))
    for (const old of ['h-10', 'px-6', 'text-base', 'font-bold', 'bg-[#1877f2]', 'rounded-[4px]']) expect(classes).not.toContain(old)
  })

  it('altura, fonte, espaçamento, cantos e foco são os mesmos do vizinho "Cadastrar manualmente" (outline, sm)', () => {
    render(
      <>
        <Button size="sm" variant="outline">Cadastrar manualmente</Button>
        <MetaConnectButton />
      </>,
    )
    const classes = classesOf(screen.getByRole('button', { name: 'Conectar com a Meta' }))
    const neighbor = classesOf(screen.getByRole('button', { name: 'Cadastrar manualmente' }))
    const shared = neighbor.filter((c) => /^(h-|px-|py-|gap-|text-xs|text-sm|font-|rounded|focus-visible:|\[&_svg\]:)/.test(c))
    expect(shared.length).toBeGreaterThan(5)
    expect(classes).toEqual(expect.arrayContaining(shared))
  })

  it('size="default" segue o tamanho padrão do diálogo (h-9)', () => {
    render(<MetaConnectButton size="default" />)
    const classes = classesOf(screen.getByRole('button'))
    expect(classes).toContain('h-9')
    expect(classes).not.toContain('h-8')
  })

  it('desabilitado mantém o title alcançável (sem pointer-events-none) e não acende no hover', () => {
    render(<MetaConnectButton disabled title="Motivo do bloqueio" />)
    const button = screen.getByRole('button')
    expect(button.hasAttribute('disabled')).toBe(true)
    expect(button.getAttribute('title')).toBe('Motivo do bloqueio')
    const classes = classesOf(button)
    expect(classes).toContain('disabled:pointer-events-auto')
    expect(classes).not.toContain('disabled:pointer-events-none')
    expect(classes).toContain('disabled:cursor-not-allowed')
  })

  it('hover usa o azul escuro da Meta, sem a cor primária do CRM, e desabilitado fica no azul de repouso', () => {
    render(<MetaConnectButton disabled />)
    const classes = classesOf(screen.getByRole('button'))
    expect(classes).toContain('hover:bg-[#0058C4]')
    expect(classes).not.toContain('hover:bg-primary/90')
    expect(classes.some((c) => c.includes('bg-primary'))).toBe(false)
    expect(classes).toContain('disabled:hover:bg-[#0064E0]')
  })

  it('repassa onClick, data-guide e aria-describedby', () => {
    const onClick = vi.fn()
    render(<MetaConnectButton onClick={onClick} data-guide="whatsapp.numeros.conectar_meta" aria-describedby="motivo" />)
    const button = screen.getByRole('button')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(button.getAttribute('data-guide')).toBe('whatsapp.numeros.conectar_meta')
    expect(button.getAttribute('aria-describedby')).toBe('motivo')
  })

  it('texto personalizado ("Tentar de novo") mantém a logo', () => {
    render(<MetaConnectButton>Tentar de novo</MetaConnectButton>)
    const button = screen.getByRole('button', { name: 'Tentar de novo' })
    expect(button.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
  })
})
