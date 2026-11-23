/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ me: vi.fn(), refetch: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: mocks.me }))

import { CompanySwitcher } from '@/features/layout/components/CompanySwitcher'

const company = (slug: string, nome: string, ultimoAcesso: string | null, extra: Record<string, unknown> = {}) => ({ id: slug, slug, nome, logoUrl: null, corPrimaria: '#111111', filiais: [], ultimoAcesso, descricao: '', icone: 'predio', ...extra })

function withCompanies(empresas: ReturnType<typeof company>[]) {
  mocks.me.mockReturnValue({ data: { empresas }, isLoading: false, refetch: mocks.refetch })
}

const open = () => fireEvent.click(screen.getByRole('button', { name: /Trocar de CRM/ }))

beforeEach(() => vi.clearAllMocks())
afterEach(() => cleanup())

describe('seletor de CRM da barra superior (#188)', () => {
  beforeEach(() =>
    withCompanies([
      company('agro', 'CRM Agro', '2026-10-05T10:00:00.000Z'),
      company('vertice', 'CRM VÃ©rtice', null),
      company('conc', 'CRM Concessionárias', '2026-10-06T10:00:00.000Z'),
    ]),
  )

  it('"Início do hub" e os CRMs como links (Ctrl+clique abre em nova aba), do último acessado ao mais antigo', () => {
    render(<CompanySwitcher currentSlug="conc" currentName="CRM Concessionárias" />)
    open()
    expect(mocks.refetch).toHaveBeenCalled()
    const links = screen.getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Início do hub', '/inicio'],
      ['CRM Concessionárias', '/conc'],
      ['CRM Agro', '/agro'],
      ['CRM VÃ©rtice', '/vertice'],
    ])
    expect(screen.getByRole('link', { name: /CRM Concessionárias/ }).getAttribute('aria-current')).toBe('page')
  })

  it('cada CRM com o logo ou, sem logo, o ícone (ZC-22) e a descrição abaixo do nome (#189)', () => {
    withCompanies([
      company('agro', 'CRM Agro', null, { logoUrl: 'https://s3/logo.png', icone: 'trator', descricao: 'Máquinas agrícolas' }),
      company('conc', 'CRM Concessionárias', null),
      company('loja', 'CRM Loja', null, { icone: 'store' }),
    ])
    render(<CompanySwitcher currentSlug="conc" currentName="CRM Concessionárias" />)
    open()
    const agro = screen.getByRole('link', { name: /CRM Agro/ })
    expect(agro.textContent).toContain('Máquinas agrícolas')
    expect(agro.querySelector('img')!.getAttribute('src')).toBe('https://s3/logo.png')
    expect(agro.querySelector('[data-testid="company-seal-icon"]')).toBeNull()
    const loja = screen.getByRole('link', { name: /CRM Loja/ })
    expect(loja.querySelector('img')).toBeNull()
    expect(loja.querySelector('[data-testid="company-seal-icon"]')!.getAttribute('data-icon')).toBe('store')
  })

  it('a busca só aparece a partir de 8 CRMs', () => {
    render(<CompanySwitcher currentSlug="conc" currentName="CRM Concessionárias" />)
    open()
    expect(screen.queryByLabelText('Buscar CRM')).toBeNull()
    cleanup()

    withCompanies(Array.from({ length: 8 }, (_, index) => company(`crm${index}`, index === 5 ? 'CRM Concessionárias' : `CRM ${index}`, null)))
    render(<CompanySwitcher currentSlug="crm0" currentName="CRM 0" />)
    open()
    fireEvent.change(screen.getByLabelText('Buscar CRM'), { target: { value: 'concessionarias' } })
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['Início do hub', 'CRM Concessionárias'])
  })

  it('com um CRM só, mostra o nome sem seletor', () => {
    withCompanies([company('agro', 'CRM Agro', null)])
    render(<CompanySwitcher currentSlug="agro" currentName="CRM Agro" />)
    expect(screen.getByText('CRM Agro')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Trocar de CRM/ })).toBeNull()
  })
})
