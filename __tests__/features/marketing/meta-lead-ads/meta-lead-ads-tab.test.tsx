/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ denied: [] as string[], overview: {} as Record<string, unknown>, forms: [] as unknown[], receipts: [] as unknown[], detail: {} as Record<string, unknown>, action: {} as Record<string, ReturnType<typeof vi.fn>> }))

vi.mock('@/features/marketing/components/meta-conversion-leads/ConversionLeadsSection', () => ({ ConversionLeadsSection: () => <p>Saída de estágios</p> }))
vi.mock('framer-motion', async () => (await import('../../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key) }) }))
vi.mock('@/features/marketing/components/meta-lead-ads/MetaConnectDialog', () => ({ MetaConnectDialog: () => <p>diálogo de conexão</p> }))
vi.mock('@/features/marketing/hooks/useMetaLeadAds', () => {
  const query = (data: unknown) => ({ isLoading: false, isError: false, data })
  const mutation = (name: string) => () => ({ isPending: false, mutate: mocks.action[name], mutateAsync: mocks.action[name] })
  return {
    useMetaLeadAdsRealtime: vi.fn(),
    useLeadAdsOverview: () => query(mocks.overview),
    useMetaForms: () => query(mocks.forms),
    useMetaForm: () => query(mocks.detail),
    useMetaReceipts: () => query({ itens: mocks.receipts, page: 1, limit: 20, total: mocks.receipts.length }),
    useVerifyPage: mutation('verify'),
    useSyncPage: mutation('sync'),
    useDisconnectPage: mutation('disconnect'),
    useSetFormActive: mutation('active'),
    useConfigureForm: mutation('configure'),
    useSimulateForm: mutation('simulate'),
    useRetryReceipt: mutation('retry'),
  }
})

import { MetaLeadAdsTab } from '@/features/marketing/components/meta-lead-ads/MetaLeadAdsTab'

const login = { disponivel: true, appId: '1', configId: '2', sdkVersion: 'v27.0', motivo: null }
const page = { id: 'p1', nome: 'Loja', estado: 'operacional', estadoLabel: 'Conectada', problema: null, verificadaEm: null, formularios: 1, formulariosAtivos: 0 }
const form = { id: 'f1', pageId: '10', paginaNome: 'Loja', nome: 'Pedido', situacaoMeta: 'ACTIVE', ativo: false, configurado: true, revisar: [], pendencias: 0, versao: 3 }

beforeEach(() => {
  mocks.denied = []
  mocks.overview = { podeConfigurar: true, login, indisponivel: null, paginas: [page] }
  mocks.forms = [form]
  mocks.receipts = []
  for (const name of ['verify', 'sync', 'disconnect', 'active', 'configure', 'simulate', 'retry']) mocks.action[name] = vi.fn().mockResolvedValue({})
})
afterEach(() => cleanup())

describe('Configurações › Marketing › Formulários da Meta', () => {
  it('gestão isolada não monta a entrada', () => {
    mocks.denied = ['marketing.view', 'marketing.configure']
    render(<MetaLeadAdsTab />)
    expect(screen.getByText('Saída de estágios')).toBeTruthy()
    expect(screen.queryByText('Recebimentos')).toBeNull()
    expect(screen.queryByText('Conectar página')).toBeNull()
  })

  it('sem a integração configurada, explica e não deixa conectar', () => {
    mocks.overview = { podeConfigurar: true, login: { ...login, disponivel: false, motivo: 'Ainda não foi configurada pelo administrador.' }, indisponivel: null, paginas: [] }
    render(<MetaLeadAdsTab />)
    expect(screen.getByText('Ainda não foi configurada pelo administrador.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Conectar página' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('quem só vê o Marketing não recebe nenhuma ação', () => {
    mocks.denied = ['marketing.configure']
    mocks.overview = { ...mocks.overview, podeConfigurar: false }
    render(<MetaLeadAdsTab />)
    expect(screen.getByRole('article', { name: 'Pedido' })).toBeTruthy()
    for (const name of ['Conectar página', 'Desconectar', 'Configurar', 'Ativar']) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('ativar só acontece depois da confirmação, com a versão lida', async () => {
    render(<MetaLeadAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Ativar' }))
    expect(mocks.action.active).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Ativar formulário' }))
    await waitFor(() => expect(mocks.action.active).toHaveBeenCalledWith({ id: 'f1', versao: 3, ativo: true }))
  })

  it('a primeira configuração sugere os campos padronizados e grava o que está na tela', async () => {
    mocks.detail = {
      ...form, configuracao: null, avisos: [], sincronizadoEm: '2026-12-31T00:00:00Z', filiais: [], vendedores: [], colunas: [{ id: 'novo', label: 'Novos' }],
      perguntas: [{ chave: 'n', rotulo: 'Seu nome', tipo: 'FULL_NAME', opcoes: [] }, { chave: 'c', rotulo: 'Seu celular', tipo: 'PHONE', opcoes: [] }],
      destinos: [{ id: 'nome', label: 'Nome do contato' }, { id: 'celular', label: 'Celular' }],
    }
    render(<MetaLeadAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Configurar' }))
    expect(screen.getByText(/não tem caixa de autorização/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }))
    await waitFor(() => expect(mocks.action.configure).toHaveBeenCalledOnce())
    expect(mocks.action.configure.mock.calls[0][0]).toMatchObject({ id: 'f1', versao: 3, configuracao: { coluna: 'novo', distribuicao: 'carteira', campos: [{ pergunta: 'n', destino: 'nome' }, { pergunta: 'c', destino: 'celular' }] } })
  })

  it('recebimento parado explica o motivo e oferece nova tentativa', () => {
    mocks.receipts = [{ id: 'r1', formularioId: 'f1', formularioNome: 'Pedido', estado: 'reconexao', estadoLabel: 'Aguardando reconexão', explicacao: 'Reconecte a página.', camposPendentes: [], recebidaEm: '2026-12-31T12:00:00Z', resolvidaEm: null, expiraEm: '2027-01-07T12:00:00Z', leadId: null, criado: false, podeRecuperar: true }]
    render(<MetaLeadAdsTab />)
    const row = within(screen.getByRole('article', { name: /^Pedido, / }))
    expect(row.getByText('Reconecte a página.')).toBeTruthy()
    fireEvent.click(row.getByRole('button', { name: 'Tentar de novo' }))
    expect(mocks.action.retry).toHaveBeenCalledWith('r1', expect.anything())
  })
})
