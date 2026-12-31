/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ list: {} as Record<string, unknown>, mode: vi.fn(), verify: vi.fn(), create: vi.fn(), update: vi.fn(), test: vi.fn(), denied: [] as string[] }))
const idle = vi.hoisted(() => () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }))
const [siteId, formId, saleId] = vi.hoisted(() => ['a', 'b', 'c'].map((char) => char.repeat(24)))
vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key) }) }))
vi.mock('@/features/marketing/hooks/useMetaWeb', () => ({
  useMetaWebConnections: () => mocks.list,
  useMetaWebOptions: () => ({
    isLoading: false, isError: false,
    data: {
      sites: [{ id: siteId, nome: 'Loja', ativo: true }],
      eventos: [
        { id: formId, nome: 'Formulário', resumo: 'Envio de formulário.', sugestao: 'Lead', compra: false, formulario: true, ativo: true },
        { id: saleId, nome: 'Venda', resumo: 'Venda fechada.', sugestao: 'Purchase', compra: true, formulario: false, ativo: true },
      ],
    },
  }),
  useMetaWebDiagnostics: () => ({ isLoading: true }),
  useVerifyMetaWeb: () => ({ ...idle(), mutate: mocks.verify }),
  useMetaWebMode: () => ({ ...idle(), mutateAsync: mocks.mode }),
  useCreateMetaWeb: () => ({ ...idle(), mutateAsync: mocks.create }),
  useUpdateMetaWeb: () => ({ ...idle(), mutateAsync: mocks.update }),
  useReconnectMetaWeb: idle,
  useTestMetaWeb: () => ({ ...idle(), mutate: mocks.test }),
}))

import { MetaWebTab } from '@/features/marketing/components/meta-web/MetaWebTab'

const em = '2026-12-30T12:00:00.000Z'
const connection = {
  id: 'c1', nome: 'Site', contaAnuncios: '55555', empresaMetaId: '88888', datasetId: '77777', credencialConfigurada: true, credencialEm: em, sites: [{ id: siteId, nome: 'Loja', ativo: true }], semSite: false, pixel: { modo: 'existente', pixelId: '77777' },
  modo: 'simulacao', ativadaEm: null, atencao: null, verificacao: { em, aprovada: true, itens: [{ chave: 'conta_anuncios', resultado: 'ok' }, { chave: 'empresa', resultado: 'nao_comprovado' }] }, ultimoTeste: null,
  mapeamentos: [{ eventoMeta: 'Lead', eventoId: formId, eventoNome: 'Formulário', ativo: true, formulario: 'form:f1' }], pendencias: [] as string[], revisao: 4, atualizadoEm: em,
}
const loaded = (...data: unknown[]) => ({ isLoading: false, isError: false, data, refetch: vi.fn() })
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.list = loaded(connection)
})
afterEach(() => cleanup())

describe('Configurações › Marketing › Meta Ads', () => {
  it('mostra ativos, sites, Pixel e o que a Meta não confirmou', () => {
    render(<MetaWebTab />)
    const card = within(screen.getByRole('article', { name: 'Site' }))
    for (const text of ['Simulação local', 'Loja', 'Formulário → Lead', 'Confirmado', 'Não foi possível confirmar']) expect(card.getByText(text)).toBeTruthy()
  })

  it.each([
    ['Ativar transmissão', 'Ativar transmissão', 'activate', connection],
    ['Pausar', 'Pausar', 'pause', { ...connection, modo: 'transmissao' }],
    ['Revogar', 'Revogar vínculo', 'revoke', connection],
  ])('%s pede confirmação e envia a revisão lida', async (abrir, confirmar, acao, item) => {
    mocks.list = loaded(item)
    render(<MetaWebTab />)
    fireEvent.click(button(abrir)!)
    expect(mocks.mode).not.toHaveBeenCalled()
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: confirmar }))
    await waitFor(() => expect(mocks.mode).toHaveBeenCalledWith({ id: 'c1', revisao: 4, acao }))
  })

  it('com pendências não ativa; revogado só mostra o diagnóstico', () => {
    mocks.list = loaded({ ...connection, pendencias: ['Escolha os sites que enviam os formulários.'] })
    const view = render(<MetaWebTab />)
    expect(button('Ativar transmissão')!.disabled).toBe(true)
    view.unmount()
    mocks.list = loaded({ ...connection, modo: 'revogado', credencialConfigurada: false, verificacao: null })
    render(<MetaWebTab />)
    expect(['Editar', 'Reconectar', 'Revogar', 'Verificar', 'Testar', 'Ativar transmissão'].map(button)).toEqual(Array(6).fill(null))
    expect(button('Diagnóstico')).toBeTruthy()
  })

  it('cada permissão mostra só as próprias ações', () => {
    mocks.denied = ['marketing.configure']
    const view = render(<MetaWebTab />)
    expect(['Novo vínculo', 'Editar', 'Reconectar', 'Revogar', 'Verificar'].map(button)).toEqual(Array(5).fill(null))
    expect(button('Ativar transmissão')).toBeTruthy()
    view.unmount()
    mocks.denied = ['marketing.manage_sends']
    render(<MetaWebTab />)
    expect(['Testar', 'Ativar transmissão'].map(button)).toEqual([null, null])
  })

  it('cadastra com o evento sugerido e a compra sempre como Purchase', async () => {
    render(<MetaWebTab />)
    fireEvent.click(button('Novo vínculo')!)
    const dialog = within(await screen.findByRole('dialog'))
    type(dialog.getByLabelText(/Nome do vínculo/), 'Site novo')
    type(dialog.getByLabelText(/ID da conta de anúncios/), 'act_55555')
    type(dialog.getByLabelText(/ID da empresa na Meta/), '88888')
    type(dialog.getByLabelText(/ID do conjunto de dados/), '77777')
    type(dialog.getByLabelText(/Token publicitário/), 'EAAG-token-publicitario-secreto')
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Formulário' }))
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Venda' }))
    expect(dialog.getByText(/Enviado como Purchase/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Cadastrar vínculo' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ contaAnuncios: '55555', siteIds: [], semSite: true, pixel: { modo: 'ausente', pixelId: null }, mapeamentos: [{ eventoMeta: 'Lead', eventoId: formId }, { eventoMeta: 'Purchase', eventoId: saleId }] })
  })

  it('com sites, escolhe se recebe os resultados de leads sem site', async () => {
    render(<MetaWebTab />)
    expect(screen.getByText('Não recebe')).toBeTruthy()
    fireEvent.click(button('Editar')!)
    const dialog = within(await screen.findByRole('dialog'))
    fireEvent.click(dialog.getByRole('checkbox', { name: /leads sem site de origem/ }))
    const save = dialog.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement
    await waitFor(() => expect(save.disabled).toBe(false))
    fireEvent.click(save)
    await waitFor(() => expect(mocks.update.mock.calls[0]![0]).toMatchObject({ id: 'c1', semSite: true }))
  })

  it('evento personalizado inválido não é salvo', async () => {
    mocks.list = loaded({ ...connection, mapeamentos: [{ ...connection.mapeamentos[0], eventoMeta: 'OrcamentoPedido' }] })
    render(<MetaWebTab />)
    fireEvent.click(button('Editar')!)
    const dialog = within(await screen.findByRole('dialog'))
    type(dialog.getByLabelText(/Nome do evento personalizado/), 'Orçamento pedido')
    fireEvent.click(dialog.getByRole('button', { name: 'Salvar alterações' }))
    expect(await dialog.findByText(/Use letras, números e _/)).toBeTruthy()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('o teste só sai com a ciência da pessoa', async () => {
    render(<MetaWebTab />)
    fireEvent.click(button('Testar')!)
    const dialog = within(await screen.findByRole('dialog'))
    type(dialog.getByLabelText(/Código de teste/), 'TEST123')
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar teste' }))
    expect(await dialog.findByText('Confirme que o teste chega à Meta')).toBeTruthy()
    expect(mocks.test).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('checkbox'))
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar teste' }))
    await waitFor(() => expect(mocks.test.mock.calls[0]![0]).toEqual({ id: 'c1', revisao: 4, codigoTeste: 'TEST123', eventoMeta: 'Lead', ciente: true }))
  })

  it('vazio orienta; erro oferece tentar de novo', () => {
    mocks.list = loaded()
    const view = render(<MetaWebTab />)
    expect(screen.getByText('Nenhum vínculo cadastrado')).toBeTruthy()
    view.unmount()
    mocks.list = { ...loaded(), data: undefined, isError: true }
    render(<MetaWebTab />)
    expect(screen.getByText('Não foi possível carregar os vínculos')).toBeTruthy()
  })
})
