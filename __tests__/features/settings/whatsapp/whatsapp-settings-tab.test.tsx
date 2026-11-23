/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../../helpers/framer-motion'
import type { WhatsAppNumberDto } from '@/features/whatsapp/numbers/types'
import type { WhatsAppTemplateDto, WhatsAppTemplateListDto } from '@/features/settings/types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn(), can: vi.fn(), push: vi.fn(), replace: vi.fn(), query: '', success: vi.fn(), error: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  const api = { get: mocks.get, put: mocks.put, post: mocks.post, delete: mocks.delete }
  return { ...actual, default: api, api }
})
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error, info: vi.fn() } }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }), useSearchParams: () => new URLSearchParams(mocks.query), usePathname: () => '/orbita/configuracoes/whatsapp' }))

import { WhatsAppSettingsTab } from '@/features/settings/components/whatsapp/WhatsAppSettingsTab'

const NUMBER: WhatsAppNumberDto = {
  id: 'n1', wabaId: '111', phoneNumberId: '222', appId: '333', displayPhoneNumber: '+55 41 99999-0000', verifiedName: 'Órbita Tintas',
  situacao: 'conectada', situacaoMotivo: null, qualidade: 'GREEN', limiteTier: 'TIER_2K', origem: 'manual',
  accessTokenConfigurado: true, appSecretConfigurado: true,
  cloudApiRegistration: { outcome: 'registered_externally', checkedAt: '2026-11-01T10:00:00.000Z', registeredAt: null, twoStepPinStored: false, warning: 'O número já estava registrado na Cloud API por outro sistema.' },
  confirmacaoLeitura: 'ao_receber', digitando: false, verificadoEm: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
}

const template = (templateId: string, name: string): WhatsAppTemplateDto => ({
  templateId, wabaId: '111', isGlobalWaba: false, name, language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: null,
  header: null, body: { text: `Texto de ${name}` }, footer: null, buttons: [], updatedAt: '2026-11-01', ownedByCompany: true, canEdit: true, canDelete: true, lockReason: null,
})
const TEMPLATES: WhatsAppTemplateListDto = { registrationId: 'n1', isGlobalWaba: false, templates: [template('t1', 'oferta_semana'), template('t2', 'aviso_entrega')], lastSyncedAt: null, syncError: null }

const ok = <T,>(data: T) => ({ data: { success: true, data } })
const axiosError = (status: number, body: Record<string, unknown>) =>
  new AxiosError('erro', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, ...body } })

function renderTab(secao: string | null = 'numero') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <WhatsAppSettingsTab secao={secao} />
    </QueryClientProvider>,
  )
  return queryClient
}

function mockGet(number: WhatsAppNumberDto | null) {
  mocks.get.mockImplementation(async (url: string) => {
    if (url === '/orbita/settings/whatsapp/number') return ok({ number })
    if (url === '/orbita/settings/whatsapp/templates') return ok(TEMPLATES)
    throw new Error(`GET inesperado: ${url}`)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.query = ''
})
afterEach(() => cleanup())

describe('aba WhatsApp — número da empresa', () => {
  it('mostra os dados do número, a situação, o limite e o aviso do registro na Cloud API, sem segredos', async () => {
    mockGet(NUMBER)
    renderTab()
    expect(await screen.findByText('Em uso: Órbita Tintas')).toBeTruthy()
    expect(screen.getAllByText('Conectada').length).toBeGreaterThan(0)
    expect(screen.getByText('2.000 destinatários por 24 h')).toBeTruthy()
    expect(screen.getByText('Alta')).toBeTruthy()
    expect(screen.getByText('O número já estava registrado na Cloud API por outro sistema.')).toBeTruthy()
    expect(screen.getAllByText('Configurado')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Remover número' })).toBeTruthy()
  })

  it('sem número: estado vazio com "Cadastrar número" e sem a aba Templates', async () => {
    mockGet(null)
    renderTab()
    expect(await screen.findByText('Nenhum número cadastrado', { selector: 'p.text-heading-small' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cadastrar número' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: /Templates/ })).toBeNull()
  })

  it('sem permissão de edição: não oferece cadastrar, trocar nem remover', async () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.edit')
    mockGet(null)
    renderTab()
    await screen.findByText(/A empresa ainda não tem número de WhatsApp/)
    expect(screen.queryByRole('button', { name: 'Cadastrar número' })).toBeNull()
  })

  it('cadastra o número pelo diálogo e grava o retorno da API', async () => {
    mockGet(null)
    mocks.put.mockResolvedValue(ok({ number: NUMBER }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar número' }))
    fireEvent.change(screen.getByLabelText('WABA ID'), { target: { value: '111' } })
    fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '222' } })
    fireEvent.change(screen.getByLabelText('App ID'), { target: { value: '333' } })
    fireEvent.change(screen.getByLabelText('App Secret'), { target: { value: 'segredo' } })
    fireEvent.change(screen.getByLabelText('Token de acesso'), { target: { value: 'EAAG' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e cadastrar' }))
    })
    await waitFor(() => expect(mocks.put).toHaveBeenCalled())
    expect(mocks.put).toHaveBeenCalledWith('/orbita/settings/whatsapp/number', {
      wabaId: '111', phoneNumberId: '222', appId: '333', accessToken: 'EAAG', appSecret: 'segredo', twoStepPin: '', confirmarTroca: false,
    })
    expect(await screen.findByText('Em uso: Órbita Tintas')).toBeTruthy()
    expect(mocks.success).toHaveBeenCalledWith('Número cadastrado e validado na Meta.')
  })

  it('recusa da Meta (422) marca o campo apontado', async () => {
    mockGet(null)
    mocks.put.mockRejectedValue(axiosError(422, { error: 'Token recusado pela Meta', code: 'TOKEN_INVALID', details: { fieldErrors: [{ field: 'accessToken', reason: 'Token recusado pela Meta' }] } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar número' }))
    for (const [label, value] of [['WABA ID', '1'], ['Phone number ID', '2'], ['App ID', '3'], ['App Secret', 's'], ['Token de acesso', 't']] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e cadastrar' }))
    })
    await waitFor(() => expect(screen.getByLabelText('Token de acesso').getAttribute('aria-invalid')).toBe('true'))
    expect(mocks.error).toHaveBeenCalledWith('Token recusado pela Meta')
  })

  it('troca de número pede confirmação (409) e reenvia com confirmarTroca', async () => {
    mockGet(NUMBER)
    mocks.put
      .mockRejectedValueOnce(axiosError(409, { error: 'Confirme a troca', code: 'NUMBER_SWAP_CONFIRMATION_REQUIRED' }))
      .mockResolvedValueOnce(ok({ number: { ...NUMBER, phoneNumberId: '999' } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Trocar número ou credenciais' }))
    fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '999' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e salvar' }))
    })
    expect(await screen.findByText(/Os próximos envios sairão do novo número/)).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Trocar número' }))
    })
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(2))
    expect(mocks.put.mock.calls[1]![1]).toMatchObject({ phoneNumberId: '999', confirmarTroca: true, accessToken: '' })
  })

  it('confirmação de leitura: escolher outro modo salva na hora (resposta otimista)', async () => {
    mockGet(NUMBER)
    mocks.put.mockResolvedValue(ok({ number: { ...NUMBER, confirmacaoLeitura: 'ao_abrir' } }))
    renderTab()
    const option = await screen.findByRole('radio', { name: /Ao abrir a conversa/ })
    await act(async () => {
      fireEvent.click(option)
    })
    expect(mocks.put).toHaveBeenCalledWith('/orbita/settings/whatsapp/read-receipt', { confirmacaoLeitura: 'ao_abrir', digitando: false })
    await waitFor(() => expect(screen.getByRole('radio', { name: /Ao abrir a conversa/ }).getAttribute('aria-checked')).toBe('true'))
  })
})

describe('aba WhatsApp — templates', () => {
  it('lista os templates do número e abre o formulário de novo template', async () => {
    mockGet(NUMBER)
    renderTab('templates')
    expect(await screen.findByText('oferta_semana')).toBeTruthy()
    expect(screen.getByText('aviso_entrega')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: /Novo template/ })[0]!)
    expect(mocks.push).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/templates/novo')
  })

  it('sem permissão de templates: sem "Novo template" e "Sincronizar" desabilitado', async () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.templates')
    mockGet(NUMBER)
    renderTab('templates')
    await screen.findByText('oferta_semana')
    expect(screen.queryByRole('button', { name: /Novo template/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Sincronizar/ }).hasAttribute('disabled')).toBe(true)
  })

  it('trocar de sub-aba navega para o caminho dela (ZC-27)', async () => {
    mockGet(NUMBER)
    renderTab('numero')
    fireEvent.click(await screen.findByRole('tab', { name: /Templates/ }))
    expect(mocks.push).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/templates', { scroll: false })
  })

  it('sem sub-aba, ou Templates sem número, redireciona para Número da empresa; ?aba=templates antigo vai para Templates', async () => {
    mockGet(null)
    renderTab('templates')
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/numero', { scroll: false }))
    cleanup()
    mocks.replace.mockReset()
    mockGet(NUMBER)
    mocks.query = 'aba=templates'
    renderTab(null)
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/templates', { scroll: false }))
  })
})
