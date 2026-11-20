/** @vitest-environment happy-dom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { DataSourceSettingsDto, EntitySourceDto } from '@/features/data-sources/types'

const mocks = vi.hoisted(() => ({ can: vi.fn(), data: vi.fn(), change: vi.fn(), tokens: vi.fn(() => [] as unknown[]) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/settings/hooks/useDataSources', () => ({
  useDataSources: () => ({ data: mocks.data(), isLoading: false, isError: false, error: null, refetch: vi.fn() }),
  useDataSourcesRealtime: vi.fn(),
  useChangeEntitySource: () => ({ mutateAsync: mocks.change, isPending: false }),
  useApiTokens: () => ({ data: mocks.tokens(), isLoading: false, isError: false, refetch: vi.fn() }),
  useCreateApiToken: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRevokeApiToken: () => ({ mutate: vi.fn() }),
}))

import { DataSourcesTab } from '@/features/settings/components/data-sources/DataSourcesTab'

const options = (api: boolean): EntitySourceDto['opcoes'] => [
  { valor: 'manual', rotulo: 'Cadastro e planilha', disponivel: true, motivo: null },
  { valor: 'api', rotulo: 'API de entrada', disponivel: api, motivo: api ? null : 'Em desenvolvimento' },
]
const row = (over: Partial<EntitySourceDto>): EntitySourceDto => ({
  entidade: 'produtos', rotulo: 'Produtos', fonte: null, total: 26, daFonte: 0, sincronizadoEm: null, falha: null, opcoes: options(false), ...over,
})
const settings: DataSourceSettingsDto = {
  entidades: [
    row({ entidade: 'produtos' }),
    row({ entidade: 'clientes', rotulo: 'Clientes', fonte: { id: 'f1', nome: 'ERP', conector: 'api' }, total: 15910, daFonte: 15905, sincronizadoEm: '2026-10-01T08:00:00.000Z', opcoes: options(true) }),
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.data.mockReturnValue(settings)
  mocks.change.mockResolvedValue(settings)
})

describe('aba Fontes de dados', () => {
  it('mostra a fonte de cada entidade, os totais e o último envio', () => {
    render(<DataSourcesTab />)
    expect(screen.getByText('Cadastro e planilha')).toBeTruthy()
    expect(screen.getByText('ERP')).toBeTruthy()
    expect(screen.getByText(/Último envio em 01\/10 às/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).toBeNull()
  })

  it('token do sistema aparece só para leitura (selo, sem Revogar); o da empresa pode ser revogado', () => {
    const base = { prefixo: 'crm_x', entidades: ['clientes'], criadoEm: '2026-10-02T10:00:00.000Z', ultimoUsoEm: null }
    mocks.tokens.mockReturnValue([{ ...base, id: 't1', nome: 'ERP da empresa', sistema: false }, { ...base, id: 's1', nome: 'ERP do grupo', sistema: true }])
    render(<DataSourcesTab />)
    expect(screen.getByText('Token do sistema')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Revogar' })).toHaveLength(1)
  })


  it('quem gerencia troca a fonte com a consequência explicada antes de confirmar', async () => {
    render(<DataSourcesTab />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Alterar' })[1]!)
    expect(screen.getByRole('button', { name: 'Confirmar troca' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Cadastro e planilha' }))
    expect(screen.getByText(/Os clientes recebidos pela API de entrada continuam no CRM e passam a ser editáveis/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar troca' }))
    expect(mocks.change).toHaveBeenCalledWith({ entidade: 'clientes', fonte: 'manual' })
  })

  it('trocar para a API: aviso certo para produtos (adota pelo SKU e continuam editáveis) e de volta para o cadastro', () => {
    const api = { valor: 'api', rotulo: 'API de entrada', disponivel: true, motivo: null } as const
    const produtos = row({ opcoes: [options(false)[0]!, api] })
    mocks.data.mockReturnValue({ ...settings, entidades: [produtos] })
    render(<DataSourcesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Alterar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'API de entrada' }))
    expect(screen.getByText('O sistema da empresa passa a enviar os produtos pela API de entrada; os já cadastrados com o mesmo SKU são adotados. Os produtos continuam editáveis no CRM.')).toBeTruthy()
    cleanup()

    mocks.data.mockReturnValue({ ...settings, entidades: [{ ...produtos, fonte: { id: 'f2', nome: 'API de entrada', conector: 'api' } }] })
    render(<DataSourcesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Alterar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Cadastro e planilha' }))
    expect(screen.getByText('Os produtos recebidos pela API de entrada continuam no CRM; a API deixa de receber produtos desta empresa.')).toBeTruthy()
  })


  it('quem só vê não tem as ações', () => {
    mocks.can.mockImplementation((key: string) => key === 'settings.datasources.view')
    render(<DataSourcesTab />)
    expect(screen.queryByRole('button', { name: 'Alterar' })).toBeNull()
  })
})
