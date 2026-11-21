/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('@/features/plans/hooks/usePlansRealtime', () => ({ usePlansRealtime: vi.fn() }))
vi.mock('@/features/plans/hooks/usePlans', () => ({
  usePlansSettings: () => mocks.query(),
  useSavePlans: () => ({ mutateAsync: mocks.save, isPending: false }),
}))

import { PlansSettingsCard } from '@/features/integrations/components/planos/PlansSettingsCard'

const plan = (id: string, over: Record<string, unknown> = {}) => ({ id, nome: `Plano ${id}`, publico: '', preco: 100, periodo: 'mensal', beneficios: ['Atendimento'], destaque: false, ativo: true, ...over })
const settings = (planos: unknown[]) => ({ data: { planos, version: 5 }, isLoading: false, isError: false, refetch: vi.fn() })

beforeEach(() => {
  mocks.perms = new Set(['integrations.planos.view', 'integrations.planos.edit'])
  mocks.query.mockReturnValue(settings([plan('a', { destaque: true })]))
  mocks.save.mockResolvedValue({ planos: [], version: 6 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const saveButton = () => screen.getByRole('button', { name: 'Salvar' })

describe('integração Planos (ZC-9)', () => {
  it('lista os planos com preço e selos; o único plano não pode ser excluído', () => {
    render(<PlansSettingsCard />)
    expect(screen.getByText('Plano a')).toBeTruthy()
    expect(screen.getByText(/R\$ 100,00\/mês · 1 benefício/)).toBeTruthy()
    expect(screen.getByText('Mais escolhido')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mantenha ao menos um plano' }).hasAttribute('disabled')).toBe(true)
    expect(saveButton().hasAttribute('disabled')).toBe(true)
  })

  it('adicionar plano pelo formulário e salvar a lista inteira com a versão atual; o selo sai do plano anterior', async () => {
    render(<PlansSettingsCard />)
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
    render(<PlansSettingsCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar plano' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Adicionar' }))
    expect(await within(dialog).findByText('Informe o nome do plano')).toBeTruthy()
    expect(within(dialog).getByText('Descreva o benefício')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar', hidden: true }).hasAttribute('disabled')).toBe(true)
  })

  it('inativar e excluir (com confirmação) só valem ao salvar', async () => {
    mocks.query.mockReturnValue(settings([plan('a'), plan('b')]))
    render(<PlansSettingsCard />)
    fireEvent.click(screen.getByRole('switch', { name: 'Plano Plano a ativo' }))
    expect(screen.getByText('Inativo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir o plano Plano b' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(screen.queryByText('Plano b')).toBeNull())
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(saveButton())
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ planos: [expect.objectContaining({ id: 'a', ativo: false })], version: 5 }))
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
