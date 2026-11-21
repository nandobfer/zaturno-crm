/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ secao: null as string | null, can: vi.fn<(key: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.secao ? `secao=${mocks.secao}` : ''),
  usePathname: () => '/acme/configuracoes',
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/settings/components/whatsapp/WhatsAppSettingsTab', () => ({ WhatsAppSettingsTab: () => <p>Aba WhatsApp</p> }))
vi.mock('@/features/settings/components/data-sources/DataSourcesTab', () => ({ DataSourcesTab: () => <p>Aba Fontes</p> }))
vi.mock('@/features/custom-fields/components/settings/ClientProfileTab', () => ({ ClientProfileTab: () => null }))
vi.mock('@/features/products/components/settings/ProductSettingsTab', () => ({ ProductSettingsTab: () => null }))
vi.mock('@/features/settings/components/dashboards/DashboardsSettingsTab', () => ({ DashboardsSettingsTab: () => null }))
vi.mock('@/features/settings/components/goals/GoalTypesTab', () => ({ GoalTypesTab: () => null }))
vi.mock('@/features/audience-presets/components/AudiencePresetsTab', () => ({ AudiencePresetsTab: () => null }))
vi.mock('@/features/alerts/components/settings/AlertSettingsTab', () => ({ AlertSettingsTab: () => null }))
vi.mock('@/features/proposals/components/settings/SalesSettingsTab', () => ({ SalesSettingsTab: () => null }))
vi.mock('@/features/sales-agent/components/settings/SalesAgentSettingsTab', () => ({ SalesAgentSettingsTab: () => null }))
vi.mock('@/features/garimpeiro/components/settings/GarimpeiroSettingsTab', () => ({ GarimpeiroSettingsTab: () => null }))
vi.mock('@/features/agenda/components/settings/PortfolioSettingsTab', () => ({ PortfolioSettingsTab: () => null }))

import { SettingsView } from '@/features/settings/components/SettingsView'

afterEach(() => {
  cleanup()
  mocks.secao = null
  mocks.can.mockImplementation(() => true)
})

describe('Configurações — aba WhatsApp', () => {
  it('é a primeira aba quando o perfil pode ver o WhatsApp', () => {
    render(<SettingsView />)
    expect(screen.getAllByRole('tab')[0]!.textContent).toContain('WhatsApp')
    expect(screen.getByText('Aba WhatsApp')).toBeTruthy()
  })

  it('?secao=whatsapp (atalho "Configurar o WhatsApp") abre a aba', () => {
    mocks.secao = 'fontes'
    const view = render(<SettingsView />)
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
    mocks.secao = 'whatsapp'
    view.rerender(<SettingsView />)
    expect(screen.getByText('Aba WhatsApp')).toBeTruthy()
  })

  it('sem settings.whatsapp.view a aba some e abre a próxima visível', () => {
    mocks.can.mockImplementation((key) => key !== 'settings.whatsapp.view')
    render(<SettingsView />)
    expect(screen.queryByRole('tab', { name: /WhatsApp/ })).toBeNull()
    expect(screen.getByText('Aba Fontes')).toBeTruthy()
  })
})
