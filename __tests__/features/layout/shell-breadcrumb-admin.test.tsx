/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('next/link', () => ({ default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => <a href={href} className={className}>{children}</a> }))

import { ShellBreadcrumb } from '@/features/layout/components/ShellBreadcrumb'
import { Skeleton } from '@/components/zaturno/skeleton'

afterEach(cleanup)

describe('caminho no topo da administração (#188)', () => {
  it('Zaturno › Administração › Integrações, com Administração voltando ao início da administração', () => {
    render(<ShellBreadcrumb root={{ label: 'Administração', href: '/administracao' }} page={{ title: 'Integrações', href: '/administracao/integracoes', isDetail: false }} trail={null} />)
    const nav = screen.getByRole('navigation', { name: 'Caminho' })
    expect(nav.textContent).toBe('ZaturnoAdministraçãoIntegrações')
    expect(screen.getByRole('link', { name: 'Administração' }).getAttribute('href')).toBe('/administracao')
    expect(screen.getByText('Integrações').getAttribute('aria-current')).toBe('page')
  })
})

describe('esqueleto redondo (#191)', () => {
  it('círculo só com altura fica redondo, sem esticar na largura da linha', () => {
    const { container } = render(<Skeleton shape="circle" height="1.5rem" />)
    const circle = container.firstElementChild as HTMLElement
    expect(circle.style.width).toBe('1.5rem')
    expect(circle.classList.contains('w-full')).toBe(false)
  })
})
