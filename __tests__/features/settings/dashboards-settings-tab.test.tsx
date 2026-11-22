/** @vitest-environment happy-dom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { DashboardSettingsDto } from '@/features/dashboard-settings/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), data: vi.fn(), save: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/settings/hooks/useDashboardSettings', () => ({
  useDashboardSettings: () => ({ data: mocks.data(), isLoading: false, isError: false, error: null, refetch: vi.fn() }),
  useDashboardSettingsRealtime: vi.fn(),
  useSaveDashboardSettings: () => ({ mutateAsync: mocks.save, mutate: mocks.save, isPending: false }),
}))

import { DashboardsSettingsTab } from '@/features/settings/components/dashboards/DashboardsSettingsTab'

const EXISTING = 'a10000000000000000000001'
const AGENT = { carteira: 'lead' as const }
const empty: DashboardSettingsDto = { prazoNaoEntregueHoras: 24, agenteVendedor: AGENT, agenteEmUso: false, indicadoresVolume: [], categoriasDisponiveis: ['Pneus de carga', 'Serviços'], atualizadoEm: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.data.mockReturnValue(empty)
  mocks.save.mockResolvedValue(empty)
})
afterEach(() => cleanup())

describe('aba Dashboards das configurações', () => {
  it('sem indicador mostra o estado vazio; criar envia a configuração inteira com o prazo atual', async () => {
    render(<DashboardsSettingsTab />)
    expect(screen.getByText('Nenhum indicador de volume')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Novo indicador/ }))
    fireEvent.change(screen.getByLabelText('Nome no dashboard'), { target: { value: 'Itens vendidos' } })
    fireEvent.change(screen.getByLabelText('Unidade'), { target: { value: 'un' } })
    const categories = screen.getByLabelText('Categorias de produto que entram')
    fireEvent.change(categories, { target: { value: 'Pneus' } })
    fireEvent.keyDown(categories, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Incluir indicador' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save.mock.calls[0]![0]).toEqual({
      input: { prazoNaoEntregueHoras: 24, agenteVendedor: AGENT, indicadoresVolume: [{ nome: 'Itens vendidos', unidade: 'un', categorias: ['Pneus de carga'], ativo: true }]},
      successMessage: 'Indicador incluído.',
    })
  })

  it('categorias são obrigatórias (mensagem pt-BR) e quem só vê não edita', async () => {
    render(<DashboardsSettingsTab />)
    fireEvent.click(screen.getByRole('button', { name: /Novo indicador/ }))
    fireEvent.change(screen.getByLabelText('Nome no dashboard'), { target: { value: 'Itens' } })
    fireEvent.change(screen.getByLabelText('Unidade'), { target: { value: 'un' } })
    fireEvent.click(screen.getByRole('button', { name: 'Incluir indicador' }))
    expect(await screen.findByText('Escolha ao menos uma categoria de produto')).toBeTruthy()
    expect(mocks.save).not.toHaveBeenCalled()
    cleanup()

    mocks.can.mockImplementation((key: string) => key === 'settings.dashboards.view')
    mocks.data.mockReturnValue({ ...empty, indicadoresVolume: [{ id: EXISTING, nome: 'Itens vendidos', unidade: 'un', categorias: ['Pneus de carga'], ativo: true }] })
    render(<DashboardsSettingsTab />)
    expect(screen.getByText('Itens vendidos')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Novo indicador/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Excluir Itens vendidos' })).toBeNull()
    expect((screen.getByLabelText('Prazo (horas)') as HTMLInputElement).disabled).toBe(true)
  })

  it('excluir pede confirmação e grava sem o indicador', async () => {
    mocks.data.mockReturnValue({ ...empty, indicadoresVolume: [{ id: EXISTING, nome: 'Itens vendidos', unidade: 'un', categorias: ['Pneus de carga'], ativo: true }] })
    render(<DashboardsSettingsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Itens vendidos' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    expect(mocks.save).toHaveBeenCalledWith({ input: { prazoNaoEntregueHoras: 24, agenteVendedor: AGENT, indicadoresVolume: []}, successMessage: 'Indicador excluído.' })
  })

  it('Agente Vendedor: só para empresa que usa o agente; grava a carteira com o resto da configuração, sem formato do funil (issue #128)', async () => {
    render(<DashboardsSettingsTab />)
    expect(screen.queryByRole('region', { name: 'Agente Atendente' })).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Funil do agente' })).toBeNull()
    cleanup()

    mocks.data.mockReturnValue({ ...empty, agenteEmUso: true })
    render(<DashboardsSettingsTab />)
    expect(screen.queryByRole('radiogroup', { name: 'Funil do agente' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Destino da passagem' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalled())
    expect(mocks.save.mock.calls[0]![0]).toEqual({
      input: { prazoNaoEntregueHoras: 24, agenteVendedor: { carteira: 'destino' }, indicadoresVolume: [] },
      successMessage: 'Configuração do Agente Atendente atualizada.',
    })
  })
})
