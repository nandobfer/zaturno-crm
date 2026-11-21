/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ replace: vi.fn(), secao: null as string | null, can: vi.fn<(key: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.secao ? `secao=${mocks.secao}` : ''),
  usePathname: () => '/acme/configuracoes',
  useRouter: () => ({ replace: mocks.replace }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/settings/components/whatsapp/WhatsAppSettingsTab', () => ({ WhatsAppSettingsTab: () => <p>Aba WhatsApp</p> }))
vi.mock('@/features/settings/components/data-sources/DataSourcesTab', () => ({ DataSourcesTab: () => <p>Aba Fontes</p> }))
vi.mock('@/features/custom-fields/components/settings/ClientProfileTab', () => ({ ClientProfileTab: () => <p>Aba Ficha</p> }))
vi.mock('@/features/products/components/settings/ProductSettingsTab', () => ({ ProductSettingsTab: () => null }))
vi.mock('@/features/settings/components/dashboards/DashboardsSettingsTab', () => ({ DashboardsSettingsTab: () => null }))
vi.mock('@/features/settings/components/goals/GoalTypesTab', () => ({ GoalTypesTab: () => null }))
vi.mock('@/features/proposals/components/settings/SalesSettingsTab', () => ({ SalesSettingsTab: () => null }))
vi.mock('@/features/sales-agent/components/settings/SalesAgentSettingsTab', () => ({ SalesAgentSettingsTab: () => null }))
vi.mock('@/features/garimpeiro/components/settings/GarimpeiroSettingsTab', () => ({ GarimpeiroSettingsTab: () => null }))
vi.mock('@/features/agenda/components/settings/PortfolioSettingsTab', () => ({ PortfolioSettingsTab: () => null }))

import { SettingsView } from '@/features/settings/components/SettingsView'

afterEach(() => {
  cleanup()
  mocks.secao = null
  mocks.replace.mockReset()
  mocks.can.mockImplementation(() => true)
})

describe('Configurações — aba pela URL (?secao=)', () => {
  it('sem ?secao= abre a primeira aba visível (WhatsApp; sem ela, Fontes de dados)', () => {
    const view = render(<SettingsView />)
    expect(screen.getByText('Aba WhatsApp')).toBeTruthy()
    view.unmount()
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.view')
    render(<SettingsView />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
  })

  it('?secao=fontes abre "Fontes de dados" (link "Ir para Fontes de dados")', () => {
    mocks.secao = 'fontes'
    render(<SettingsView />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
  })

  it('trocar de aba à mão tira o ?secao= da URL, para o próximo link "Ir para Fontes de dados" voltar a abrir a aba', () => {
    mocks.secao = 'fontes'
    render(<SettingsView />)
    const ficha = screen.getByRole('tab', { name: /Ficha do cliente/ })
    fireEvent.mouseDown(ficha)
    fireEvent.click(ficha)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes', { scroll: false })
  })

  it('cenário completo: link → volta à aba à mão (URL sem ?secao=, escolha mantida) → link de novo reabre Fontes', () => {
    mocks.secao = 'fontes'
    const view = render(<SettingsView />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
    const ficha = screen.getByRole('tab', { name: /Ficha do cliente/ })
    fireEvent.mouseDown(ficha)
    fireEvent.click(ficha)
    // O router.replace tira o ?secao=: a aba escolhida à mão continua.
    mocks.secao = null
    view.rerender(<SettingsView />)
    expect(screen.getByText('Aba Ficha')).toBeTruthy()
    // Novo clique no link "Ir para Fontes de dados".
    mocks.secao = 'fontes'
    view.rerender(<SettingsView />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
  })

  it('aba pedida que a pessoa não pode ver cai na primeira visível', () => {
    mocks.secao = 'fontes'
    mocks.can.mockImplementation((key: string) => key !== 'settings.datasources.view' && key !== 'settings.whatsapp.view')
    render(<SettingsView />)
    expect(screen.getByText('Aba Ficha')).toBeTruthy()
    expect(screen.queryByText('Aba Fontes')).toBeNull()
  })
})
