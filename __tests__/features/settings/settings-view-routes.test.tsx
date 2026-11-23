/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  query: '',
  loading: false,
  can: vi.fn<(key: string) => boolean>(() => true),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.query),
  usePathname: () => '/acme/configuracoes',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ isLoading: mocks.loading, can: mocks.can, canAny: (keys: readonly string[]) => keys.some((key) => mocks.can(key)) }),
}))
vi.mock('@/features/settings/components/whatsapp/WhatsAppSettingsTab', () => ({ WhatsAppSettingsTab: ({ secao }: { secao: string | null }) => <p>Aba WhatsApp {secao ?? ''}</p> }))
vi.mock('@/features/settings/components/data-sources/DataSourcesTab', () => ({ DataSourcesTab: () => <p>Aba Fontes</p> }))
vi.mock('@/features/custom-fields/components/settings/ClientProfileTab', () => ({ ClientProfileTab: () => <p>Aba Ficha</p> }))
vi.mock('@/features/products/components/settings/ProductSettingsTab', () => ({ ProductSettingsTab: () => null }))
vi.mock('@/features/settings/components/dashboards/DashboardsSettingsTab', () => ({ DashboardsSettingsTab: () => null }))
vi.mock('@/features/settings/components/goals/GoalTypesTab', () => ({ GoalTypesTab: () => null }))
vi.mock('@/features/audience-presets/components/AudiencePresetsTab', () => ({ AudiencePresetsTab: () => null }))
vi.mock('@/features/alerts/components/settings/AlertSettingsTab', () => ({ AlertSettingsTab: () => <p>Aba Alertas</p> }))
vi.mock('@/features/proposals/components/settings/SalesSettingsTab', () => ({ SalesSettingsTab: () => null }))
vi.mock('@/features/sales-agent/components/settings/SalesAgentSettingsTab', () => ({ SalesAgentSettingsTab: () => null }))
vi.mock('@/features/garimpeiro/components/settings/GarimpeiroSettingsTab', () => ({ GarimpeiroSettingsTab: () => null }))
vi.mock('@/features/agenda/components/settings/PortfolioSettingsTab', () => ({ PortfolioSettingsTab: () => null }))

import { SettingsView } from '@/features/settings/components/SettingsView'

afterEach(() => {
  cleanup()
  mocks.query = ''
  mocks.loading = false
  mocks.replace.mockReset()
  mocks.push.mockReset()
  mocks.can.mockImplementation(() => true)
})

describe('Configurações — cada aba no caminho (ZC-27)', () => {
  it('/{empresa}/configuracoes/fontes abre Fontes de dados, sem redirecionar', () => {
    render(<SettingsView aba="fontes" />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Fontes de dados/ }).getAttribute('aria-selected')).toBe('true')
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('o caminho-base redireciona para a primeira aba visível (WhatsApp; sem ela, Fontes de dados)', () => {
    const view = render(<SettingsView aba={null} />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/whatsapp', { scroll: false })
    expect(screen.queryByText(/Aba WhatsApp/)).toBeNull()
    view.unmount()
    mocks.replace.mockReset()
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.view')
    render(<SettingsView aba={null} />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/fontes', { scroll: false })
  })

  it('não redireciona enquanto as permissões carregam', () => {
    mocks.loading = true
    render(<SettingsView aba={null} />)
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('trocar de aba navega para o caminho dela (entrada nova no histórico)', () => {
    render(<SettingsView aba="fontes" />)
    fireEvent.click(screen.getByRole('tab', { name: /Ficha do cliente/ }))
    expect(mocks.push).toHaveBeenCalledWith('/acme/configuracoes/ficha', { scroll: false })
  })

  it('aba sem permissão ou desconhecida cai na primeira visível', () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.datasources.view' && key !== 'settings.whatsapp.view')
    const view = render(<SettingsView aba="fontes" />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/ficha', { scroll: false })
    expect(screen.queryByText('Aba Fontes')).toBeNull()
    expect(screen.queryByRole('tab', { name: /WhatsApp/ })).toBeNull()
    view.unmount()
    mocks.replace.mockReset()
    render(<SettingsView aba="nao-existe" />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/ficha', { scroll: false })
  })

  it('endereço antigo ?secao=<aba> redireciona para o caminho da aba, mantendo os demais parâmetros', () => {
    mocks.query = 'secao=whatsapp&aba=templates'
    render(<SettingsView aba={null} />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/whatsapp?aba=templates', { scroll: false })
  })

  it('?secao= de aba sem permissão cai na primeira visível', () => {
    mocks.query = 'secao=fontes'
    mocks.can.mockImplementation((key: string) => key !== 'settings.datasources.view')
    render(<SettingsView aba={null} />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/whatsapp', { scroll: false })
  })

  it('a sub-aba do caminho chega à aba; sub-aba em aba sem sub-abas volta para a aba', () => {
    const view = render(<SettingsView aba="whatsapp" secao="templates" />)
    expect(screen.getByText('Aba WhatsApp templates')).toBeTruthy()
    view.unmount()
    render(<SettingsView aba="alertas" secao="qualquer" />)
    expect(mocks.replace).toHaveBeenCalledWith('/acme/configuracoes/alertas', { scroll: false })
  })
})
