/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import { tabRouter } from '../../helpers/tab-route'

const mocks = vi.hoisted(() => ({
  loading: false,
  can: vi.fn<(key: string) => boolean>(() => true),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', async () => (await import('../../helpers/tab-route')).nextNavigationMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ isLoading: mocks.loading, can: mocks.can, canAny: (keys: readonly string[]) => keys.some((key) => mocks.can(key)) }),
}))
vi.mock('@/features/settings/components/whatsapp/WhatsAppSettingsTab', () => ({ WhatsAppSettingsTab: () => <p>Aba WhatsApp</p> }))
vi.mock('@/features/settings/components/data-sources/DataSourcesTab', () => ({ DataSourcesTab: () => <p>Aba Fontes</p> }))
vi.mock('@/features/custom-fields/components/settings/ClientProfileTab', () => ({ ClientProfileTab: () => <p>Aba Ficha</p> }))
vi.mock('@/features/products/components/settings/ProductSettingsTab', () => ({ ProductSettingsTab: () => null }))
vi.mock('@/features/settings/components/dashboards/DashboardsSettingsTab', () => ({ DashboardsSettingsTab: () => null }))
vi.mock('@/features/settings/components/goals/GoalTypesTab', () => ({ GoalTypesTab: () => null }))
vi.mock('@/features/audience-presets/components/AudiencePresetsTab', () => ({ AudiencePresetsTab: () => null }))
vi.mock('@/features/alerts/components/settings/AlertSettingsTab', () => ({ AlertSettingsTab: () => <p>Aba Alertas</p> }))
vi.mock('@/features/proposals/components/settings/SalesSettingsTab', () => ({ SalesSettingsTab: () => null }))
vi.mock('@/features/sales-agent/components/settings/SalesAgentSettingsTab', () => ({ SalesAgentSettingsTab: () => null }))
vi.mock('@/features/classificador/components/settings/ClassificadorSettingsTab', () => ({ ClassificadorSettingsTab: () => null }))
vi.mock('@/features/agenda/components/settings/PortfolioSettingsTab', () => ({ PortfolioSettingsTab: () => null }))
vi.mock('@/features/marketing/components/settings/MarketingSettingsTab', () => ({ MarketingSettingsTab: () => <p>Aba Marketing</p> }))
vi.mock('@/features/garimpeiro/components/settings/GarimpeiroSettingsTab', () => ({ GarimpeiroSettingsTab: () => null }))
vi.mock('@/features/garimpeiro/hooks/useGarimpeiro', () => ({ useGarimpeiroSettings: () => ({ data: undefined }) }))

import { SettingsView } from '@/features/settings/components/SettingsView'

const BASE = '/acme/configuracoes'
const open = (href: string) => {
  tabRouter.reset(href)
  return render(<SettingsView />)
}

afterEach(() => {
  cleanup()
  mocks.loading = false
  mocks.can.mockImplementation(() => true)
})

describe('Configurações — cada aba no caminho (ZC-27)', () => {
  it('/{empresa}/configuracoes/fontes abre Fontes de dados, sem redirecionar', () => {
    open(`${BASE}/fontes`)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Fontes de dados/ }).getAttribute('aria-selected')).toBe('true')
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })

  it('ZC-93: /{empresa}/configuracoes/marketing abre para quem consulta ou configura e some para os demais', () => {
    mocks.can.mockImplementation((key) => key === 'marketing.configure')
    const view = open(`${BASE}/marketing`)
    expect(screen.getByText('Aba Marketing')).toBeTruthy()
    view.unmount()
    mocks.can.mockImplementation((key) => key === 'data_sources.view')
    open(`${BASE}/marketing`)
    expect(screen.queryByText('Aba Marketing')).toBeNull()
  })

  it('o caminho-base redireciona para a primeira aba visível (WhatsApp; sem ela, Fontes de dados)', () => {
    const view = open(BASE)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/whatsapp`)
    expect(screen.getByText('Aba WhatsApp')).toBeTruthy()
    view.unmount()
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.view')
    open(BASE)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/fontes`)
  })

  it('não redireciona enquanto as permissões carregam', () => {
    mocks.loading = true
    open(BASE)
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })

  it('sem nenhuma aba visível mostra o aviso em vez de carregar para sempre, sem redirecionar', () => {
    mocks.can.mockImplementation(() => false)
    open(BASE)
    expect(screen.getByText('Nenhuma configuração disponível')).toBeTruthy()
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
    expect(tabRouter.replace).not.toHaveBeenCalled()
  })

  it('trocar de aba muda o caminho sem entrada nova no histórico (ZC-59), sem remontar a tela', () => {
    open(`${BASE}/fontes`)
    const header = screen.getByRole('heading', { name: 'Configurações' })
    fireEvent.click(screen.getByRole('tab', { name: /Ficha do cliente/ }))
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/ficha`)
    expect(tabRouter.push).not.toHaveBeenCalled()
    expect(screen.getByText('Aba Ficha')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Configurações' })).toBe(header)
  })

  it('aba sem permissão ou desconhecida cai na primeira visível', () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.datasources.view' && key !== 'settings.whatsapp.view')
    const view = open(`${BASE}/fontes`)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/ficha`)
    expect(screen.queryByText('Aba Fontes')).toBeNull()
    expect(screen.queryByRole('tab', { name: /WhatsApp/ })).toBeNull()
    view.unmount()
    open(`${BASE}/nao-existe`)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/ficha`)
  })

  it('endereço antigo ?secao=<aba> redireciona para o caminho da aba, mantendo os demais parâmetros', () => {
    open(`${BASE}?secao=whatsapp&aba=templates`)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/whatsapp?aba=templates`)
  })

  it('?secao= de aba sem permissão cai na primeira visível', () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.datasources.view')
    open(`${BASE}?secao=fontes`)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/whatsapp`)
  })

  it('sub-aba fica com a aba; sub-aba em aba sem sub-abas volta para a aba', () => {
    open(`${BASE}/whatsapp/templates`)
    expect(screen.getByText('Aba WhatsApp')).toBeTruthy()
    expect(tabRouter.replace).not.toHaveBeenCalled()
    cleanup()
    open(`${BASE}/alertas/qualquer`)
    expect(tabRouter.replace).toHaveBeenCalledWith(`${BASE}/alertas`)
    expect(screen.getByText('Aba Alertas')).toBeTruthy()
  })
})
