/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ list: {} as Record<string, unknown>, mode: vi.fn(), verify: vi.fn(), create: vi.fn(), denied: [] as string[] }))
const idle = vi.hoisted(() => () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }))
vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key) }) }))
vi.mock('@/features/marketing/hooks/useMetaWhatsApp', () => ({
  useMetaConnections: () => mocks.list,
  useMetaConnectionOptions: () => ({ isLoading: false, isError: false, data: { numeros: [{ id: 'a'.repeat(24), titulo: 'Vendas', wabaId: 'w1', ativo: true }], eventos: [] } }),
  useMetaDiagnostics: () => ({ isLoading: true }),
  useVerifyMeta: () => ({ ...idle(), mutate: mocks.verify }),
  useMetaMode: () => ({ ...idle(), mutateAsync: mocks.mode }),
  useCreateMetaConnection: () => ({ ...idle(), mutateAsync: mocks.create }),
  useUpdateMetaConnection: idle,
  useReconnectMeta: idle,
  useTestMeta: idle,
}))

import { MetaWhatsAppTab } from '@/features/marketing/components/meta-whatsapp/MetaWhatsAppTab'

const connection = {
  id: 'c1', nome: 'Matriz', numero: { id: 'n1', titulo: 'Vendas', ativo: true }, whatsappNumberId: 'n1', wabaId: 'w1', contaAnuncios: '55555', datasetId: '77777', credencialConfigurada: true, credencialEm: '2026-12-30T12:00:00.000Z',
  modo: 'simulacao', ativadaEm: null, atencao: null, verificacao: { em: '2026-12-30T12:00:00.000Z', aprovada: true, itens: [{ chave: 'numero', resultado: 'ok' }, { chave: 'conta_anuncios', resultado: 'nao_comprovado' }] }, ultimoTeste: null,
  mapeamentos: [{ eventoMeta: 'Purchase', eventoId: 'e1', eventoNome: 'Venda', ativo: true }], pendencias: [] as string[], revisao: 4, atualizadoEm: '2026-12-30T12:00:00.000Z',
}
const loaded = (...data: unknown[]) => ({ isLoading: false, isError: false, data, refetch: vi.fn() })
const button = (name: string | RegExp) => screen.queryByRole('button', { name }) as HTMLButtonElement | null

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.list = loaded(connection)
})
afterEach(() => cleanup())

describe('Configurações › Marketing › Meta Ads — WhatsApp', () => {
  it('mostra o vínculo, o que a Meta confirmou e o que não confirmou', () => {
    render(<MetaWhatsAppTab />)
    const card = within(screen.getByRole('article', { name: 'Matriz' }))
    expect(card.getByText('Simulação local')).toBeTruthy()
    expect(card.getByText('Venda → Compra')).toBeTruthy()
    expect(card.getByText('Confirmado')).toBeTruthy()
    expect(card.getByText('Não foi possível confirmar')).toBeTruthy()
  })

  it('ativar pede confirmação e envia a revisão lida', async () => {
    render(<MetaWhatsAppTab />)
    fireEvent.click(button('Ativar transmissão')!)
    expect(mocks.mode).not.toHaveBeenCalled()
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText(/os anteriores, não/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Ativar transmissão' }))
    await waitFor(() => expect(mocks.mode).toHaveBeenCalledWith({ id: 'c1', revisao: 4, acao: 'activate' }))
  })

  it('com pendências, mostra o que falta e não deixa ativar', () => {
    mocks.list = loaded({ ...connection, pendencias: ['Ligue ao menos um evento comercial.'] })
    render(<MetaWhatsAppTab />)
    expect(screen.getByText('Ligue ao menos um evento comercial.')).toBeTruthy()
    expect(button('Ativar transmissão')!.disabled).toBe(true)
  })

  it('vínculo em atenção não testa; transmitindo, oferece pausar', () => {
    mocks.list = loaded({ ...connection, modo: 'transmissao', atencao: { codigo: 'credencial_invalida', texto: 'x', em: connection.credencialEm } })
    render(<MetaWhatsAppTab />)
    expect(screen.getByText('Requer atenção')).toBeTruthy()
    expect(button('Testar')!.disabled).toBe(true)
    expect(button('Pausar')!.disabled).toBe(false)
  })

  it('cada permissão mostra só as próprias ações', () => {
    mocks.denied = ['marketing.configure']
    const view = render(<MetaWhatsAppTab />)
    expect([button('Editar'), button('Reconectar'), button('Verificar'), button('Novo vínculo')]).toEqual([null, null, null, null])
    expect(button('Ativar transmissão')).toBeTruthy()
    view.unmount()
    mocks.denied = ['marketing.manage_sends']
    render(<MetaWhatsAppTab />)
    expect([button('Testar'), button('Ativar transmissão')]).toEqual([null, null])
    expect(button('Editar')).toBeTruthy()
  })

  it('vazio orienta; erro oferece tentar de novo', () => {
    mocks.list = loaded()
    const view = render(<MetaWhatsAppTab />)
    expect(screen.getByText('Nenhum vínculo cadastrado')).toBeTruthy()
    view.unmount()
    mocks.list = { ...loaded(), data: undefined, isError: true }
    render(<MetaWhatsAppTab />)
    expect(screen.getByText('Não foi possível carregar os vínculos')).toBeTruthy()
  })

  it('o cadastro usa campo de senha para a credencial e não envia incompleto', async () => {
    render(<MetaWhatsAppTab />)
    fireEvent.click(button('Novo vínculo')!)
    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('input[type="password"]')).toBeTruthy()
    const submit = within(dialog).getAllByRole('button').at(-1)!
    fireEvent.click(submit)
    await waitFor(() => expect(mocks.create).not.toHaveBeenCalled())
  })
})
