/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  keys: new Set<string>(),
  ownCompany: vi.fn(),
  planOverview: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => ({ ...(await import('../../helpers/tab-route')).nextNavigationMock(), useParams: () => ({ slug: 'orbita' }) }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ isLoading: false, can: (key: string) => mocks.keys.has(key) }) }))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock('@/features/company-plan/hooks/useCompanyPlan', () => ({ useCompanyPlanOverview: (enabled: boolean) => mocks.planOverview(enabled) }))
vi.mock('@/features/company-plan/components/PlanSummaryCard', () => ({ PlanSummaryCard: ({ catalogHref }: { catalogHref: string }) => <p>plano {catalogHref}</p> }))
vi.mock('@/features/companies/components/own/OwnBranchUsage', () => ({ OwnBranchUsage: () => <p>uso de filiais</p> }))
vi.mock('@/features/companies/hooks/useCompanies', () => ({
  ownCompanyTarget: (slug: string) => ({ cacheId: `slug:${slug}`, apiBase: `/${slug}/company` }),
  useOwnCompany: (slug: string, enabled: boolean) => mocks.ownCompany(slug, enabled),
  useSaveOwnCompany: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))
vi.mock('@/features/companies/components/theme/CompanyThemeForm', () => ({
  CompanyThemeForm: ({ target, readOnly, onSubmit }: { target: { apiBase: string }; readOnly: boolean; onSubmit: (input: unknown) => Promise<boolean> }) => (
    <div>
      <p>tema {target.apiBase}{readOnly ? ' só leitura' : ''}</p>
      <button type="button" onClick={() => void onSubmit({ corPrimaria: '#112233' })}>Salvar tema</button>
    </div>
  ),
}))
vi.mock('@/features/companies/components/RegionsPanel', () => ({
  RegionsPanel: ({ target, canEdit }: { target: { apiBase: string }; canEdit: boolean }) => <p>regionais {target.apiBase}{canEdit ? ' editável' : ''}</p>,
}))
vi.mock('@/features/companies/components/BranchesPanel', () => ({
  BranchesPanel: ({ target, canEdit, canImport, header }: { target: { apiBase: string }; canEdit: boolean; canImport: boolean; header: React.ReactNode }) => (
    <div>
      {header}
      <p>filiais {target.apiBase}{canEdit ? ' editável' : ''}{canImport ? ' importável' : ''}</p>
    </div>
  ),
}))

import { CompanyDataPage } from '@/features/companies/components/CompanyDataPage'

const COMPANY = { id: 'c1', nome: 'Órbita Pneus', slug: 'orbita', ativa: true }
const visiblePanel = () => document.querySelector('[role="tabpanel"]:not([hidden])')!.textContent
const grant = (...keys: string[]) => keys.forEach((key) => mocks.keys.add(key))

beforeEach(() => {
  tabRouter.reset('/orbita/empresa')
  mocks.keys.clear()
  mocks.ownCompany.mockReturnValue({ data: COMPANY, isLoading: false, isError: false })
  mocks.planOverview.mockReturnValue({ data: undefined })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Cadastros › Empresa (ZC-17)', () => {
  it('as mesmas quatro abas da Administração; cada uma no caminho (ZC-27) e fala com /{slug}/company', () => {
    grant('company.data.view', 'company.data.edit', 'company.branches.edit', 'company.branches.import')
    render(<CompanyDataPage />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/empresa/dados')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Dados gerais', 'Tema', 'Regionais', 'Filiais'])
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Filiais' }))
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/empresa/filiais')
    expect(visiblePanel()).toBe('uso de filiais' + 'filiais /orbita/company editável importável')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Regionais' }))
    expect(visiblePanel()).toBe('regionais /orbita/company editável')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tema' }))
    expect(visiblePanel()).toContain('tema /orbita/company')
  })

  it('Dados gerais: mesmo formulário, sem "Empresa ativa"; salvar envia só nome e identificador', async () => {
    grant('company.data.view', 'company.data.edit')
    mocks.mutateAsync.mockResolvedValue({ id: 'c1', slug: 'orbita' })
    render(<CompanyDataPage />)
    expect(screen.queryByText('Empresa ativa')).toBeNull()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Órbita Pneus SA' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ nome: 'Órbita Pneus SA', slug: 'orbita' }))
    expect(tabRouter.routerReplace).not.toHaveBeenCalled()
  })

  it('Tema salva pela rota da empresa', async () => {
    grant('company.data.view', 'company.data.edit')
    mocks.mutateAsync.mockResolvedValue(COMPANY)
    render(<CompanyDataPage />)
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Tema' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar tema' }))
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ corPrimaria: '#112233' }))
  })

  it('trocar o identificador pede confirmação e leva ao endereço novo, mantendo a aba', async () => {
    grant('company.data.view', 'company.data.edit')
    tabRouter.reset('/orbita/empresa?aba=dados')
    mocks.mutateAsync.mockResolvedValue({ id: 'c1', slug: 'orbita-nova' })
    render(<CompanyDataPage />)
    fireEvent.change(screen.getByLabelText('Identificador na URL'), { target: { value: 'orbita-nova' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    const confirm = await screen.findByRole('button', { name: 'Trocar endereço' })
    expect(mocks.mutateAsync).not.toHaveBeenCalled()
    fireEvent.click(confirm)
    await waitFor(() => expect(tabRouter.routerReplace).toHaveBeenCalledWith('/orbita-nova/empresa/dados'))
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ nome: 'Órbita Pneus', slug: 'orbita-nova' })
  })

  it('sem company.data.edit nem company.branches.*: tudo só leitura', () => {
    grant('company.data.view')
    render(<CompanyDataPage />)
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.getByText(/tema \/orbita\/company só leitura/)).toBeTruthy()
    expect(screen.getByText('regionais /orbita/company')).toBeTruthy()
    expect(screen.getByText('filiais /orbita/company')).toBeTruthy()
  })

  it('só company.branches.edit: apenas Regionais e Filiais, sem ler o cadastro da empresa', () => {
    grant('company.branches.edit')
    render(<CompanyDataPage />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Regionais', 'Filiais'])
    expect(visiblePanel()).toBe('regionais /orbita/company editável')
    expect(mocks.ownCompany).toHaveBeenCalledWith('orbita', false)
  })

  it('aba sem permissão e o endereço antigo ?aba= redirecionam para o caminho da aba', () => {
    grant('company.branches.edit')
    tabRouter.reset('/orbita/empresa/tema')
    const view = render(<CompanyDataPage />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/empresa/regionais')
    view.unmount()
    grant('company.data.view')
    tabRouter.reset('/orbita/empresa?aba=filiais')
    render(<CompanyDataPage />)
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/empresa/filiais')
    expect(visiblePanel()).toContain('filiais /orbita/company')
  })

  it('com company_plan.view, Dados gerais mostra o plano com o caminho para trocar no Meu plano', () => {
    grant('company.data.view', 'company_plan.view')
    mocks.planOverview.mockReturnValue({ data: { plano: { id: 'lua' } } })
    render(<CompanyDataPage />)
    expect(mocks.planOverview).toHaveBeenCalledWith(true)
    expect(screen.getByText('plano /orbita/meu-plano/planos')).toBeTruthy()
  })
})
