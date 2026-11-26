/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../../helpers/framer-motion'
import type { WhatsAppWebInstanceDto, WhatsAppWebInstancesDto } from '@/features/whatsapp/evolution/types'

const mocks = vi.hoisted(() => ({ query: null as unknown, can: vi.fn(), setActive: vi.fn(), action: vi.fn(), search: '' }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mocks.search) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/settings/hooks/useWhatsAppWebInstances', () => ({
  useWhatsAppWebInstances: () => mocks.query,
  useWhatsAppWebRealtime: vi.fn(),
  useSetWhatsAppWebInstanceActive: () => ({ mutate: mocks.setActive, isPending: false }),
  useWhatsAppWebInstanceAction: () => ({ mutate: mocks.action, isPending: false }),
}))
// Os diálogos têm testes próprios: aqui só se confere quando abrem.
vi.mock('@/features/settings/components/whatsapp/web/wizard/CreateInstanceWizard', () => ({
  CreateInstanceWizard: ({ open, instance }: { open: boolean; instance: { id: string } | null }) => (open ? <div data-testid="wizard">{instance?.id ?? 'nova'}</div> : null),
}))
vi.mock('@/features/settings/components/whatsapp/web/InstanceDetailsDialog', () => ({
  InstanceDetailsDialog: ({ instance }: { instance: { id: string } | null }) => (instance ? <div data-testid="details">{instance.id}</div> : null),
}))
vi.mock('@/features/settings/components/whatsapp/web/RenameInstanceDialog', () => ({ RenameInstanceDialog: () => null }))

import { WhatsAppWebTab } from '@/features/settings/components/whatsapp/web/WhatsAppWebTab'

const instance = (over: Partial<WhatsAppWebInstanceDto> = {}): WhatsAppWebInstanceDto => ({
  id: 'i1', rotulo: 'Comercial', titulo: 'Comercial', ativo: true, state: 'connected', profile: { name: 'Loja', number: '5531999990000', pictureUrl: null }, numero: '5531999990000',
  qr: null, qrLimitReached: false, conflito: null, webhook: { registrado: true, erro: null }, confirmacaoLeitura: 'nao_enviar', digitando: false,
  respostaCelular: { modo: 'passar_vendedor', minutos: 30 }, criaLeads: true, criadaEm: '2026-11-25T12:00:00.000Z', criadaPor: null, indisponivel: false, ...over,
})
const data = (over: Partial<WhatsAppWebInstancesDto> = {}, limite: number | null = 3, usado = 1): WhatsAppWebInstancesDto => ({
  instances: [instance()],
  disponivel: true,
  uso: { item: { feature: 'instancias_whatsapp_web', label: 'Instâncias de WhatsApp Web', limite, usado, janela: null }, limiares: { alerta: 80, critico: 100 } },
  ...over,
})
const ok = (value: WhatsAppWebInstancesDto) => ({ data: value, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.can.mockReturnValue(true)
  mocks.query = ok(data())
})
afterEach(() => cleanup())

describe('aba WhatsApp Web', () => {
  it('contador "N de M instâncias" com limite; só o total sem limite', () => {
    render(<WhatsAppWebTab />)
    expect(screen.getByTestId('whatsapp-web-usage').textContent).toContain('1 de 3 instâncias')
    cleanup()
    mocks.query = ok(data({}, null, 2))
    render(<WhatsAppWebTab />)
    expect(screen.getByTestId('whatsapp-web-usage').textContent).toBe('2 instâncias ativas')
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('estados: carregando, erro com "Tentar novamente", vazio e servidor indisponível', () => {
    mocks.query = { data: undefined, isLoading: true, isError: false, refetch: vi.fn() }
    const { container } = render(<WhatsAppWebTab />)
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy()
    cleanup()
    const refetch = vi.fn()
    mocks.query = { data: undefined, isLoading: false, isError: true, error: new Error('x'), refetch }
    render(<WhatsAppWebTab />)
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(refetch).toHaveBeenCalled()
    cleanup()
    mocks.query = ok(data({ instances: [], disponivel: false }))
    render(<WhatsAppWebTab />)
    expect(screen.getByText('Nenhuma instância de WhatsApp Web')).toBeTruthy()
    expect(screen.getByTestId('whatsapp-web-unavailable').textContent).toContain('O WhatsApp Web não está disponível no momento. Fale com o suporte.')
    expect(screen.getByRole('button', { name: /Nova instância/ }).hasAttribute('disabled')).toBe(true)
  })

  it('lista com estado da conexão; desativar pede confirmação; ativar vai direto', () => {
    mocks.query = ok(data({ instances: [instance(), instance({ id: 'i2', titulo: 'Pós-venda', ativo: false, state: 'disconnected', profile: null, numero: null })] }))
    render(<WhatsAppWebTab />)
    expect(screen.getByText('Conectada')).toBeTruthy()
    expect(screen.getByText('Desconectada')).toBeTruthy()
    const switches = screen.getAllByRole('switch')
    fireEvent.click(switches[0]!)
    expect(mocks.setActive).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Desativar' }))
    expect(mocks.setActive).toHaveBeenCalledWith({ instance: expect.objectContaining({ id: 'i1' }), ativo: false })
    fireEvent.click(switches[1]!)
    expect(mocks.setActive).toHaveBeenLastCalledWith({ instance: expect.objectContaining({ id: 'i2' }), ativo: true })
  })

  it('R3: só com view, sem criar nem o interruptor', () => {
    mocks.can.mockImplementation((key: string) => key === 'settings.whatsapp.view')
    render(<WhatsAppWebTab />)
    expect(screen.queryByRole('button', { name: /Nova instância/ })).toBeNull()
    expect(screen.getByRole('switch').hasAttribute('disabled') || screen.getByRole('switch').getAttribute('aria-disabled') === 'true').toBe(true)
    expect(screen.getByText('Você pode ver, mas não criar nem alterar as instâncias.')).toBeTruthy()
  })

  it('?instancia= (atalho "Reconectar"): desconectada abre o assistente; conectada abre os detalhes', () => {
    mocks.search = 'instancia=i1'
    mocks.query = ok(data({ instances: [instance({ state: 'disconnected', profile: null })] }))
    render(<WhatsAppWebTab />)
    expect(screen.getByTestId('wizard').textContent).toBe('i1')
    cleanup()
    mocks.query = ok(data())
    render(<WhatsAppWebTab />)
    expect(screen.getByTestId('details').textContent).toBe('i1')
  })
})
