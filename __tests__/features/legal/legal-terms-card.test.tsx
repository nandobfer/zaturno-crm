/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ overview: vi.fn(), version: vi.fn(), publish: vi.fn(), perms: new Set<string>() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/layout/hooks/useUnsavedChangesGuard', () => ({
  useUnsavedChangesGuard: () => ({ guard: (action: () => void) => action(), dialog: { open: false, saving: false, onContinue: vi.fn(), onDiscard: vi.fn() } }),
}))
vi.mock('@/features/legal/hooks/useLegalRealtime', () => ({ useLegalRealtime: vi.fn() }))
vi.mock('@/features/legal/hooks/useLegal', () => ({
  useLegalOverview: () => mocks.overview(),
  useLegalVersion: (versao: number | null) => mocks.version(versao),
  usePublishLegal: () => ({ mutateAsync: mocks.publish, isPending: false }),
}))

import { LegalTermsCard } from '@/features/integrations/components/termos/LegalTermsCard'

const vigente = {
  versao: 2,
  publicadoEm: '2026-11-20T13:00:00.000Z',
  publicadoPor: 'u1',
  publicadoPorNome: 'Ana',
  notas: 'Ajustes',
  termosDeUso: '# Termos v2',
  politicaPrivacidade: '# Privacidade v2',
}
const overview = (current: typeof vigente | null) => ({
  data: { vigente: current, historico: current ? [{ ...current }, { ...current, versao: 1, notas: '' }] : [] },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})

beforeEach(() => {
  mocks.perms = new Set(['integrations.termos.view', 'integrations.termos.edit'])
  mocks.overview.mockReturnValue(overview(vigente))
  mocks.version.mockReturnValue({ data: undefined, isError: false })
  mocks.publish.mockResolvedValue({ versao: 3 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const termos = () => document.getElementById('legal-termos') as HTMLTextAreaElement
const publishButton = () => screen.getByRole('button', { name: 'Publicar nova versão' })

describe('integração Termos e privacidade', () => {
  it('rascunho parte da vigente; publicar só depois de mudar o texto e confirmar, com os textos novos', async () => {
    render(<LegalTermsCard />)
    expect(termos().value).toBe('# Termos v2')
    expect(screen.getByText(/Versão vigente: 2/)).toBeTruthy()
    expect(publishButton().hasAttribute('disabled')).toBe(true)

    fireEvent.change(termos(), { target: { value: '# Termos v3' } })
    await waitFor(() => expect(termos().value).toBe('# Termos v3'))
    await waitFor(() => expect(publishButton().hasAttribute('disabled')).toBe(false))
    fireEvent.click(publishButton())
    const confirm = await screen.findByRole('button', { name: 'Publicar' })
    expect(screen.getByText(/precisarão aceitar a versão 3/)).toBeTruthy()
    fireEvent.click(confirm)
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledWith({ termosDeUso: '# Termos v3', politicaPrivacidade: '# Privacidade v2', notas: '' }))
  })

  it('sem versão publicada: avisa que o cadastro fica fechado e o histórico fica vazio', () => {
    mocks.overview.mockReturnValue(overview(null))
    render(<LegalTermsCard />)
    expect(screen.getByText(/o cadastro de novos usuários fica fechado/)).toBeTruthy()
    expect(screen.getByText('Nenhuma versão publicada')).toBeTruthy()
  })

  it('sem permissão de editar: só a leitura da vigente, sem publicar', () => {
    mocks.perms = new Set(['integrations.termos.view'])
    render(<LegalTermsCard />)
    expect(screen.queryByRole('button', { name: 'Publicar nova versão' })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Termos de uso' })).toBeTruthy()
  })

  it('"Ver" do histórico abre o texto daquela versão', async () => {
    render(<LegalTermsCard />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver versão 1' }))
    await waitFor(() => expect(mocks.version).toHaveBeenLastCalledWith(1))
  })
})
