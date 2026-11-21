/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn(), updateIntegration: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('next/link', () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/administracao/integracoes/planos', useSearchParams: () => new URLSearchParams() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/features/integrations/hooks/useIntegrations', () => ({
  useUpdateIntegration: () => ({ mutateAsync: mocks.updateIntegration, isPending: false }),
  integrationErrorMessage: (_e: unknown, fallback: string) => fallback,
}))
vi.mock('@/features/integrations/hooks/useIntegrationDebugLogs', () => ({
  useIntegrationDebugLogs: () => ({ mode: 'realtime', loading: false, error: null, refresh: vi.fn() }),
}))
vi.mock('@/features/integrations/hooks/useIntegrationStatusLive', () => ({ useIntegrationStatusLive: vi.fn() }))
vi.mock('@/features/plans/hooks/usePlansRealtime', () => ({ usePlansRealtime: vi.fn() }))
vi.mock('@/features/plans/hooks/usePlans', () => ({
  usePlansSettings: () => mocks.query(),
  useSavePlans: () => ({ mutateAsync: mocks.save, isPending: false }),
}))

import { PlansSettingsCard } from '@/features/integrations/components/planos/PlansSettingsCard'
import { IntegrationEditor } from '@/features/integrations/components/detail/IntegrationEditor'
import type { IntegrationDetailDto } from '@/features/integrations/types'

const detail: IntegrationDetailDto = {
  id: 'planos',
  name: 'Planos',
  description: 'Preços e benefícios exibidos na página inicial',
  environment: 'interno',
  debugMode: false,
  publicValues: {},
  secrets: {},
  encryptionKeyConfigured: true,
  stored: true,
  health: { status: 'ok' },
  canEdit: true,
  swaggerUrl: null,
  canExplore: false,
  explorerAuth: null,
}

/** Página da integração Planos de verdade: o card dentro do editor, com o rodapé único "Desfazer"/"Salvar". */
const renderPage = () => render(<IntegrationEditor id="planos" data={detail} />)

const plan = (id: string, over: Record<string, unknown> = {}) => ({ id, nome: `Plano ${id}`, publico: '', preco: 100, periodo: 'mensal', beneficios: ['Atendimento'], destaque: false, ativo: true, ...over })
const settings = (planos: unknown[]) => ({ data: { planos, version: 5 }, isLoading: false, isError: false, refetch: vi.fn() })

beforeEach(() => {
  mocks.perms = new Set(['integrations.planos.view', 'integrations.planos.edit'])
  mocks.query.mockReturnValue(settings([plan('a', { destaque: true })]))
  mocks.save.mockResolvedValue({ planos: [], version: 6 })
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const saveButton = () => screen.getByRole('button', { name: 'Salvar' })

describe('integração Planos (ZC-9)', () => {
  it('lista os planos com preço e selos; o único plano não pode ser excluído', () => {
    renderPage()
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.getByText(/R\$ 100,00\/mês · 1 benefício/)).toBeTruthy()
    expect(screen.getByText('Mais escolhido')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mantenha ao menos um plano' }).hasAttribute('disabled')).toBe(true)
    expect(saveButton().hasAttribute('disabled')).toBe(true)
  })

  it('adicionar plano pelo formulário e salvar a lista inteira com a versão atual; o selo sai do plano anterior', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar plano' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/^Nome/), { target: { value: 'Rede' } })
    fireEvent.change(within(dialog).getByLabelText('Benefício 1'), { target: { value: 'Lojas ilimitadas' } })
    fireEvent.click(within(dialog).getByRole('switch', { name: /Mais escolhido/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }))
    await waitFor(() => expect(screen.getByText('Rede')).toBeTruthy())
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    const sent = mocks.save.mock.calls[0]![0] as { planos: Array<{ nome: string; destaque: boolean; beneficios: string[] }>; version: number }
    expect(sent.version).toBe(5)
    expect(sent.planos.map((item) => [item.nome, item.destaque])).toEqual([['Plano a', false], ['Rede', true]])
    expect(sent.planos[1]!.beneficios).toEqual(['Lojas ilimitadas'])
  })

  it('formulário recusa plano sem nome ou sem benefício (nada entra na lista)', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar plano' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }))
    expect(await within(dialog).findByText('Informe o nome do plano')).toBeTruthy()
    expect(within(dialog).getByText('Descreva o benefício')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar', hidden: true }).hasAttribute('disabled')).toBe(true)
  })

  it('inativar e excluir (com confirmação) só valem ao salvar', async () => {
    mocks.query.mockReturnValue(settings([plan('a'), plan('b')]))
    renderPage()
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    expect(screen.getByText('Inativo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir o plano Plano b' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(screen.queryByText('Plano b')).toBeNull())
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ planos: [expect.objectContaining({ id: 'a', ativo: false })], version: 5 }))
  })

  it('a página tem um só "Desfazer" e um só "Salvar": os do rodapé, que também valem para os planos', async () => {
    mocks.query.mockReturnValue(settings([plan('a'), plan('b')]))
    renderPage()
    expect(screen.getAllByRole('button', { name: 'Salvar' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Desfazer' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    expect(saveButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await waitFor(() => expect(screen.queryByText('Inativo')).toBeNull())
    expect(saveButton().hasAttribute('disabled')).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
    expect(mocks.updateIntegration).not.toHaveBeenCalled()
  })

  it('com o Geral e os planos alterados, o "Salvar" do rodapé grava os dois, primeiro o Geral', async () => {
    mocks.updateIntegration.mockResolvedValue({ ...detail, debugMode: true })
    mocks.query.mockReturnValue(settings([plan('a'), plan('b')]))
    renderPage()
    fireEvent.click(screen.getByRole('switch', { name: /Modo debug/ }))
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1))
    expect(mocks.updateIntegration).toHaveBeenCalledTimes(1)
    expect(mocks.updateIntegration.mock.invocationCallOrder[0]!).toBeLessThan(mocks.save.mock.invocationCallOrder[0]!)
    expect(mocks.save).toHaveBeenCalledWith({ planos: [expect.objectContaining({ id: 'a', ativo: false }), expect.objectContaining({ id: 'b' })], version: 5 })
  })

  it('se o Geral falha ao salvar, o "Salvar" do rodapé para e os planos não são gravados', async () => {
    mocks.updateIntegration.mockRejectedValue(new Error('falhou'))
    mocks.query.mockReturnValue(settings([plan('a'), plan('b')]))
    renderPage()
    fireEvent.click(screen.getByRole('switch', { name: /Modo debug/ }))
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.updateIntegration).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(mocks.save).not.toHaveBeenCalled()
    expect(saveButton().hasAttribute('disabled')).toBe(false)
  })

  it('o card fora da página não tem botões próprios de salvar ou desfazer', () => {
    render(<PlansSettingsCard />)
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Adicionar plano' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull()
  })

  it('só visualizar: sem adicionar, salvar nem controles; sem permissão de ver: nada', () => {
    mocks.perms = new Set(['integrations.planos.view'])
    render(<PlansSettingsCard />)
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Adicionar plano' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull()
    cleanup()
    mocks.perms = new Set()
    const { container } = render(<PlansSettingsCard />)
    expect(container.textContent).toBe('')
  })
})
