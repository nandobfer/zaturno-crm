/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ query: {} as Record<string, unknown>, list: {} as Record<string, unknown>, denied: [] as string[], authorize: vi.fn(), activate: vi.fn(), pause: vi.fn(), retry: vi.fn(), validate: vi.fn(), locate: vi.fn(), success: vi.fn(), error: vi.fn() }))

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key), canAny: (keys: string[]) => keys.some((key) => !mocks.denied.includes(key)), isLoading: false }) }))
vi.mock('@/features/marketing/hooks/useGoogleAds', () => {
  const idle = { isPending: false, isSuccess: false, variables: undefined, mutate: vi.fn(), mutateAsync: vi.fn() }
  return {
    DELIVERY_PAGE_SIZE: 10,
    useGoogleAds: () => mocks.query,
    useGoogleDeliveries: () => mocks.list,
    useAuthorizeGoogle: () => ({ ...idle, mutate: mocks.authorize }),
    useDisconnectGoogle: () => idle, useRefreshGoogleAccounts: () => idle, useSelectGoogleAccounts: () => idle, useCreateMapping: () => idle, useUpdateMapping: () => idle,
    useLocateGoogleAction: () => ({ ...idle, mutateAsync: mocks.locate }),
    useActivateMapping: () => ({ ...idle, mutateAsync: mocks.activate }),
    usePauseMapping: () => ({ ...idle, mutateAsync: mocks.pause }),
    useRetryDelivery: () => ({ ...idle, mutateAsync: mocks.retry }),
    useValidateDelivery: () => ({ ...idle, mutateAsync: mocks.validate }),
  }
})

import { MarketingGoogleAdsTab } from '@/features/marketing/components/google-ads/MarketingGoogleAdsTab'

const loaded = (data: unknown) => ({ isLoading: false, isError: false, data, refetch: vi.fn() })
const mapping = {
  id: 'v1', evento: { id: 'e1', nome: 'Venda', ativo: true }, origem: { tipo: 'sites', siteId: null, formId: null, nome: 'Todos os sites' }, conexaoId: 'c1', acaoId: 'a1', contaNome: 'Loja', acaoNome: 'Compra', primaria: true, ecl: false,
  modo: 'simulacao', situacao: 'simulando', problema: null, validadaEm: '2026-12-20T12:00:00.000Z', podeAtivar: true, configuracao: 3, desde: '2026-12-01T12:00:00.000Z', ativadoEm: null, ativadoPorNome: null, versao: 5,
}
const connection = { id: 'c1', rotulo: 'Conta Google', situacao: 'ativa', contas: [], acoes: [{ id: 'a1', nome: 'Compra', contaNome: 'Loja', janelaDias: 30, umaPorClique: false, primaria: true, aceitaContato: false }], atualizadaEm: null, versao: 1 }
const delivery = {
  id: 'd1', tentativa:'t1', modo: 'transmissao', revisao: 1, contaNome: 'Loja', acaoNome: 'Compra', situacao: 'incerto', impedimentos: [], motivo: 'Sem confirmação.', avisos: [], ultimaEm: null, proximaEm: null, correcaoExterna: false, podeRepetir: true, validacao: null,
  leadId: 'l1', leadCodigo: 'L-1', acontecimento: 'venda', eventos: ['Venda'], ocorridaEm: '2026-12-20T12:00:00.000Z',
}
const overview = (extra: object = {}) => loaded({ configurado: true, indisponivel: null, conexoes: [connection], vinculos: [mapping], eventos: [{ id: 'e1', nome: 'Venda', ativo: true }], sites: [], podeAtivar: true, ...extra })
const page = (items: unknown[]) => loaded({ data: items, pagination: { page: 1, limit: 10, total: items.length, totalPages: 1 } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.query = overview()
  mocks.list = page([])
  window.history.replaceState(null, '', '/acme/configuracoes/marketing/google-ads')
})
afterEach(() => cleanup())

describe('subaba Google Ads', () => {
  it('retoma uma simulação pausada pela situação do vínculo, sem ativar envios reais', async () => {
    mocks.query = overview({ vinculos: [{ ...mapping, situacao: 'pausado', podeAtivar: false, validadaEm: null }] })
    render(<MarketingGoogleAdsTab />)
    expect(screen.queryByRole('button', { name: 'Pausar Venda' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retomar Venda' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retomar vínculo' }))
    await waitFor(() => expect(mocks.pause).toHaveBeenCalledWith({ id: 'v1', versao: 5, pausado: false }))
    expect(mocks.activate).not.toHaveBeenCalled()
  })

  it('uma transmissão pausada exige nova ativação e aceita lista sem paginação', () => {
    mocks.query = overview({ vinculos: [{ ...mapping, modo: 'transmissao', situacao: 'pausado' }] })
    mocks.list = loaded({ data: [] })
    render(<MarketingGoogleAdsTab />)
    expect(screen.getByRole('button', { name: 'Ativar envio de Venda' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Pausar Venda|Retomar Venda/ })).toBeNull()
    expect(screen.getByText('Nenhum envio encontrado')).toBeTruthy()
  })

  it('ativar mostra destino, dados e o risco da ação primária, e confirma a versão lida', async () => {
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Ativar envio de Venda' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Loja › Compra')
    expect(dialog.textContent).toContain('pode mudar os lances')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ativar envio' }))
    await waitFor(() => expect(mocks.activate).toHaveBeenCalledWith({ id: 'v1', versao: 5, configuracao: 3 }))
  })

  it('sem gerir envios não há ativação; sem configurar não há conexão nem edição', () => {
    mocks.denied = ['marketing.manage_sends', 'marketing.configure']
    render(<MarketingGoogleAdsTab />)
    for (const name of [/Ativar envio/, /Editar/, /Pausar/, /Conectar/, /Desconectar/]) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('resultado incerto só repete depois de a pessoa confirmar que conferiu', async () => {
    mocks.list = page([delivery])
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Enviar de novo' }))
    expect(mocks.retry).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Conferi, enviar de novo' }))
    await waitFor(() => expect(mocks.retry).toHaveBeenCalledWith({ id: 'd1', tentativa:'t1', confirmarIncerto: true }))
  })

  it('validar avisa que os dados saem do CRM, mostra o destino atual e confirma exatamente ele', async () => {
    mocks.list = page([{ ...delivery, modo: 'simulacao', situacao: 'simulado', validacao: { vinculoId: 'v1', configuracao: 3, contaNome: 'Loja nova', acaoNome: 'Compra' } }])
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Validar com o Google' }))
    expect(screen.getByRole('alertdialog').textContent).toContain('Os dados deste acontecimento saem do CRM')
    expect(screen.getByRole('alertdialog').textContent).toContain('Loja nova › Compra')
    expect(mocks.validate).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Validar com o Google' }))
    await waitFor(() => expect(mocks.validate).toHaveBeenCalledWith({ id: 'd1', vinculoId: 'v1', configuracao: 3 }))
  })

  it('o ID da ação no Google Ads é conferido no servidor; ID inválido não sai da tela', async () => {
    const contaId = 'a'.repeat(24)
    mocks.query = overview({ conexoes: [{ ...connection, contas: [{ id: contaId, nome: 'Loja', selecionada: true }] }] })
    mocks.locate.mockResolvedValue({ acaoId: 'a1' })
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const field = screen.getByLabelText('ID da ação no Google Ads')
    fireEvent.change(field, { target: { value: '12-3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Localizar ação' }))
    await screen.findByText('Informe só os números do ID da ação')
    expect(mocks.locate).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '123' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    await waitFor(() => expect(mocks.locate).toHaveBeenCalledWith({ connectionId: 'c1', contaId, acaoGoogleId: '123' }))
  })

  it('sem o aplicativo explica o que falta; sem conexão oferece conectar', () => {
    mocks.query = overview({ configurado: false, conexoes: [], vinculos: [] })
    const view = render(<MarketingGoogleAdsTab />)
    expect(screen.getByText('Google Ads ainda não disponível')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Conectar com o Google' })).toBeNull()
    view.unmount()
    mocks.query = overview({ conexoes: [], vinculos: [] })
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Conectar com o Google' }))
    expect(mocks.authorize.mock.calls[0]![0]).toBeNull()
  })

  it('avisa o retorno do Google uma vez e limpa o endereço; código desconhecido é ignorado', () => {
    window.history.replaceState(null, '', '/acme/configuracoes/marketing/google-ads?google=conta_diferente&situacao=falha')
    const view = render(<MarketingGoogleAdsTab />)
    expect(mocks.error).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('?situacao=falha')
    view.unmount()
    window.history.replaceState(null, '', '?google=<script>')
    render(<MarketingGoogleAdsTab />)
    expect(mocks.error).toHaveBeenCalledTimes(1)
    expect(mocks.success).not.toHaveBeenCalled()
  })

  it('erro oferece tentar de novo', () => {
    const refetch = vi.fn()
    mocks.query = { isLoading: false, isError: true, data: undefined, error: null, refetch }
    render(<MarketingGoogleAdsTab />)
    fireEvent.click(screen.getByRole('button', { name: /Tentar/ }))
    expect(refetch).toHaveBeenCalled()
  })
})
