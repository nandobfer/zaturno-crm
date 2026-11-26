/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../../helpers/framer-motion'
import type { WhatsAppWebInstanceDto } from '@/features/whatsapp/evolution/types'

const mocks = vi.hoisted(() => ({ live: null as unknown, create: vi.fn(), connect: vi.fn(), action: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/settings/hooks/useWhatsAppWebInstances', () => ({
  useCreateWhatsAppWebInstance: () => ({ mutate: mocks.create, isPending: false }),
  useWhatsAppWebInstance: () => ({ data: mocks.live }),
  useConnectWhatsAppWebInstance: () => ({ mutate: mocks.connect, isPending: false }),
  useWhatsAppWebInstanceAction: () => ({ mutate: mocks.action, isPending: false }),
}))

import { CreateInstanceWizard } from '@/features/settings/components/whatsapp/web/wizard/CreateInstanceWizard'

const instance = (over: Partial<WhatsAppWebInstanceDto> = {}): WhatsAppWebInstanceDto => ({
  id: 'i1', rotulo: 'Comercial', titulo: 'Comercial', ativo: true, state: 'disconnected', profile: null, numero: null, qr: null, qrLimitReached: false, conflito: null,
  webhook: { registrado: true, erro: null }, confirmacaoLeitura: 'nao_enviar', digitando: false, respostaCelular: { modo: 'passar_vendedor', minutos: 30 }, criaLeads: true,
  criadaEm: '2026-11-25T12:00:00.000Z', criadaPor: null, indisponivel: false, ...over,
})

const stepOf = () => document.querySelector('[data-step]')?.getAttribute('data-step')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.live = null
  mocks.create.mockImplementation((_input: unknown, options: { onSuccess: (result: unknown) => void }) => {
    mocks.live = instance()
    options.onSuccess({ instance: instance(), webhook: { ok: true, erro: null } })
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('assistente de nova instância de WhatsApp Web', () => {
  it('rótulo validado enquanto digita; criar leva à forma de conexão', async () => {
    render(<CreateInstanceWizard open onOpenChange={vi.fn()} />)
    expect(stepOf()).toBe('rotulo')
    const button = screen.getByRole('button', { name: /Criar instância/ })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText(/Rótulo da instância/), { target: { value: 'Comercial' } })
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
    fireEvent.click(button)
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ rotulo: 'Comercial' }, expect.anything()))
    await waitFor(() => expect(stepOf()).toBe('modo'))
    expect(screen.getByText('QR code')).toBeTruthy()
    expect(screen.getByText('Código de pareamento')).toBeTruthy()
  })

  it('logo após criar: sucesso do webhook aparece; falha mostra o motivo com "Tentar novamente"', () => {
    mocks.live = instance()
    const { rerender } = render(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    expect(stepOf()).toBe('modo')
    expect(document.querySelector('[data-webhook="ok"]')).toBeTruthy()
    const erro = 'Não foi possível registrar o recebimento de mensagens desta instância.'
    mocks.live = instance({ webhook: { registrado: false, erro } })
    rerender(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    expect(screen.getByRole('alert').textContent).toContain(erro)
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }))
    expect(mocks.action).toHaveBeenCalledWith({ instance: expect.objectContaining({ id: 'i1' }), action: 'webhook' })
  })

  it('QR: pede o primeiro código, mostra a contagem e "QR x de y"; no limite, "Gerar novo QR"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-11-25T12:00:05.000Z'))
    mocks.live = instance()
    const { rerender } = render(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    fireEvent.click(document.querySelector('[data-mode="qr"]')!)
    expect(stepOf()).toBe('conectar')
    expect(mocks.connect).toHaveBeenCalledWith({ mode: 'qr' })
    mocks.live = instance({ state: 'waiting', qr: { mode: 'qr', base64: 'data:image/png;base64,AAAA', pairingCode: null, count: 2, limit: 30, generatedAt: '2026-11-25T12:00:00.000Z', expiresAt: '2026-11-25T12:00:40.000Z' } })
    rerender(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    expect(screen.getByTestId('qr-countdown').textContent).toBe('Renova em 35 s · QR 2 de 30')
    expect(screen.getByAltText('QR code de conexão do WhatsApp')).toBeTruthy()
    mocks.live = instance({ qrLimitReached: true })
    rerender(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    fireEvent.click(screen.getByRole('button', { name: /Gerar novo QR/ }))
    expect(mocks.connect).toHaveBeenLastCalledWith({ mode: 'qr' })
  })

  it('código de pareamento: telefone validado em tempo real e o código em fonte grande', async () => {
    mocks.live = instance()
    const { rerender } = render(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    fireEvent.click(document.querySelector('[data-mode="pairing"]')!)
    const button = screen.getByRole('button', { name: /Gerar código de pareamento/ })
    fireEvent.change(screen.getByLabelText(/Número do celular/), { target: { value: '3199' } })
    await waitFor(() => expect(screen.getByText('Informe o número com DDI e DDD (ex.: 5531999999999)')).toBeTruthy())
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText(/Número do celular/), { target: { value: '+55 31 99999-0000' } })
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
    await act(async () => fireEvent.click(button))
    expect(mocks.connect).toHaveBeenCalledWith({ mode: 'pairing', numero: '5531999990000' })
    mocks.live = instance({ state: 'waiting', qr: { mode: 'pairing', base64: null, pairingCode: 'ABCD1234', count: 1, limit: 30, generatedAt: '2026-11-25T12:00:00.000Z', expiresAt: '2026-11-25T12:00:40.000Z' } })
    rerender(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    const code = screen.getByTestId('pairing-code')
    expect(code.textContent).toBe('ABCD1234')
    expect(code.classList.contains('text-4xl')).toBe(true)
    expect(code.classList.contains('font-mono')).toBe(true)
  })

  it('conectado: mostra o perfil e "Concluir" fecha', () => {
    const onOpenChange = vi.fn()
    mocks.live = instance({ state: 'connected', profile: { name: 'Loja Centro', number: '5531999990000', pictureUrl: null } })
    render(<CreateInstanceWizard open onOpenChange={onOpenChange} instance={instance()} />)
    expect(stepOf()).toBe('conectada')
    expect(screen.getByTestId('instance-connected')).toBeTruthy()
    expect(screen.getByText('Loja Centro')).toBeTruthy()
    expect(screen.getByText('+55 (31) 9 9999-0000')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('conflito de número aparece com o motivo na etapa de conexão', () => {
    mocks.live = instance({ conflito: 'Este número já está cadastrado na Meta API desta empresa.' })
    render(<CreateInstanceWizard open onOpenChange={vi.fn()} instance={instance()} />)
    fireEvent.click(document.querySelector('[data-mode="pairing"]')!)
    expect(screen.getByRole('alert').textContent).toContain('Este número já está cadastrado na Meta API desta empresa.')
  })
})
