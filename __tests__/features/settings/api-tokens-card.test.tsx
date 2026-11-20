/** @vitest-environment jsdom */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ tokens: vi.fn(), create: vi.fn(), revoke: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/settings/hooks/useDataSources', () => ({
  useApiTokens: () => ({ data: mocks.tokens(), isLoading: false, isError: false, refetch: vi.fn() }),
  useCreateApiToken: () => ({ mutateAsync: mocks.create, isPending: false }),
  useRevokeApiToken: () => ({ mutate: mocks.revoke }),
}))

import { ApiTokensCard } from '@/features/settings/components/data-sources/ApiTokensCard'

const TOKEN = 'crm_' + 'a'.repeat(43)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tokens.mockReturnValue([{ id: 't1', nome: 'ERP da empresa', prefixo: 'crm_aaaaaaaa', entidades: ['clientes', 'produtos'], criadoEm: '2026-10-01T10:00:00.000Z', ultimoUsoEm: null }])
  mocks.create.mockResolvedValue({ token: TOKEN, item: {} })
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } })
})

describe('tokens da API de entrada', () => {
  it('lista com prefixo, o que pode enviar e último uso; quem só vê não gera nem revoga', () => {
    const { rerender } = render(<ApiTokensCard canManage />)
    expect(screen.getByText('crm_aaaaaaaa…')).toBeTruthy()
    expect(screen.getByText(/Clientes, Produtos · ainda não usado/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Documentação/ }).getAttribute('href')).toBe('/api/docs')
    rerender(<ApiTokensCard canManage={false} />)
    expect(screen.queryByRole('button', { name: /Gerar token/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revogar' })).toBeNull()
  })

  it('gerar: nome obrigatório; o token aparece uma vez, para copiar', async () => {
    render(<ApiTokensCard canManage />)
    fireEvent.click(screen.getByRole('button', { name: /Gerar token/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Gerar token' }))
    expect(await screen.findByText('Informe ao menos 2 caracteres')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Nome (quem vai usar)'), { target: { value: 'ERP novo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gerar token' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ nome: 'ERP novo', entidades: ['clientes'] }))
    expect(await screen.findByText(TOKEN)).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copiar token' }))
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(TOKEN)
  })

  it('revogar pede confirmação antes', async () => {
    render(<ApiTokensCard canManage />)
    fireEvent.click(screen.getByRole('button', { name: 'Revogar' }))
    expect(mocks.revoke).not.toHaveBeenCalled()
    expect(await screen.findByText(/Revogar o token “ERP da empresa”\?/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Revogar' }).at(-1)!)
    expect(mocks.revoke).toHaveBeenCalledWith('t1')
  })
})
