/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/features/company-plan/components/CompanyPlanCard', () => ({ CompanyPlanCard: () => null }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  adminCompanyTarget: (id: string) => ({ cacheId: id, apiBase: `/companies/${id}` }),
  useCompany: (id: string | null) => ({ data: id ? { id, slug: 'acme', nome: 'Acme' } : undefined, isLoading: false, isError: false }),
  useBranches: () => ({ data: [] }),
  useSaveCompany: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))
vi.mock('@/features/companies/components/CompanyForm', () => ({ CompanyForm: () => <p>dados gerais</p> }))
vi.mock('@/features/companies/components/theme/CompanyThemeForm', () => ({ CompanyThemeForm: () => <p>tema</p> }))
vi.mock('@/features/companies/components/RegionsPanel', () => ({ RegionsPanel: () => <p>regionais</p> }))
vi.mock('@/features/companies/components/BranchesPanel', () => ({ BranchesPanel: ({ target }: { target: { apiBase: string } }) => <p>filiais {target.apiBase}</p> }))

import { CompanyDetailPage } from '@/features/companies/components/CompanyDetailPage'

const visiblePanel = () => document.querySelector('[role="tabpanel"]:not([hidden])')!.textContent

beforeEach(() => tabRouter.reset('/administracao/empresas/c1'))
afterEach(cleanup)

describe('cadastro da empresa em abas', () => {
  it('quatro abas, cada uma no caminho (ZC-27); a escolhida mostra só o seu conteúdo', () => {
    render(<CompanyDetailPage id="c1" />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/administracao/empresas/c1/dados')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Dados gerais', 'Tema', 'Regionais', 'Filiais'])
    expect(visiblePanel()).toBe('dados gerais')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Filiais' }))
    expect(tabRouter.path).toBe('/administracao/empresas/c1/filiais')
    expect(screen.getByRole('tab', { name: 'Filiais' }).getAttribute('aria-selected')).toBe('true')
    // A Administração continua falando com /companies/{id} (companies.* e branches.*).
    expect(visiblePanel()).toBe('filiais /companies/c1')
  })

  it('empresa nova: só os dados gerais, sem abas', () => {
    render(<CompanyDetailPage id={null} />)
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(visiblePanel()).toBe('dados gerais')
    expect(screen.queryByText(/^filiais/)).toBeNull()
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })
})
