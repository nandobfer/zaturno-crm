/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../../helpers/framer-motion'
import { tabRouter } from '../../../helpers/tab-route'
import type { WhatsAppNumberDto } from '@/features/whatsapp/numbers/types'
import type { WhatsAppTemplateDto, WhatsAppTemplateListDto } from '@/features/settings/types'

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn(), can: vi.fn(), success: vi.fn(), error: vi.fn() }))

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
vi.mock('next/navigation', async () => (await import('../../../helpers/tab-route')).nextNavigationMock())

import { WhatsAppSettingsTab } from '@/features/settings/components/whatsapp/WhatsAppSettingsTab'

const NUMBER: WhatsAppNumberDto = {
  id: 'n1', titulo: 'Órbita Tintas', rotulo: null, ativo: true, wabaId: '111', phoneNumberId: '222', appId: '333', displayPhoneNumber: '+55 41 99999-0000', verifiedName: 'Órbita Tintas',
  situacao: 'conectada', situacaoMotivo: null, qualidade: 'GREEN', limiteTier: 'TIER_2K', origem: 'manual', coexistencia: null,
  accessTokenConfigurado: true, appSecretConfigurado: true,
  cloudApiRegistration: { outcome: 'registered_externally', checkedAt: '2026-11-01T10:00:00.000Z', registeredAt: null, twoStepPinStored: false, warning: 'O número já estava registrado na Cloud API por outro sistema.' },
  confirmacaoLeitura: 'ao_receber', digitando: false, verificadoEm: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
}
const SECOND: WhatsAppNumberDto = { ...NUMBER, id: 'n2', titulo: 'Pós-venda', rotulo: 'Pós-venda', phoneNumberId: '444', wabaId: '555', displayPhoneNumber: '+55 41 98888-0000' }

const template = (templateId: string, name: string): WhatsAppTemplateDto => ({
  templateId, wabaId: '111', isGlobalWaba: false, name, language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: null,
  header: null, body: { text: `Texto de ${name}` }, footer: null, buttons: [], updatedAt: '2026-11-01', ownedByCompany: true, canEdit: true, canDelete: true, lockReason: null,
})
const TEMPLATES: WhatsAppTemplateListDto = { registrationId: 'n1', isGlobalWaba: false, templates: [template('t1', 'oferta_semana'), template('t2', 'aviso_entrega')], lastSyncedAt: null, syncError: null }
const TEMPLATES_N2: WhatsAppTemplateListDto = { ...TEMPLATES, registrationId: 'n2', templates: [template('t9', 'pos_venda')] }

const ok = <T,>(data: T) => ({ data: { success: true, data } })
const axiosError = (status: number, body: Record<string, unknown>) =>
  new AxiosError('erro', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, ...body } })

const BASE = '/orbita/settings/whatsapp/numbers'

function renderTab(secao: string | null = 'meta', query = '') {
  tabRouter.reset(`/orbita/configuracoes/whatsapp${secao ? `/${secao}` : ''}${query}`)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <WhatsAppSettingsTab />
    </QueryClientProvider>,
  )
  return queryClient
}

function mockGet(numbers: WhatsAppNumberDto[]) {
  mocks.get.mockImplementation(async (url: string, config?: { params?: { numero?: string } }) => {
    if (url === BASE) return ok({ numbers })
    if (url === `${BASE}/embedded-signup`) return ok({ config: { disponivel: false, appId: null, configId: null, sdkVersion: 'v27.0', motivo: 'O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno.' }, link: '/orbita/configuracoes/whatsapp/meta?conectar=meta', orientacao: [] })
    if (url === '/orbita/settings/whatsapp/templates') return ok(config?.params?.numero === 'n2' ? TEMPLATES_N2 : TEMPLATES)
    if (url === '/orbita/settings/whatsapp/web/instances') return ok({ instances: [], disponivel: true, uso: { item: { feature: 'instancias_whatsapp_web', label: 'Instâncias de WhatsApp Web', limite: null, usado: 0, janela: null }, limiares: { alerta: 80, critico: 100 } } })
    throw new Error(`GET inesperado: ${url}`)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})
afterEach(() => cleanup())

describe('aba WhatsApp — números da empresa', () => {
  it('lista os números com a situação, o interruptor "Ativo" e as ações; o subtítulo conta os ativos', async () => {
    mockGet([NUMBER, { ...SECOND, ativo: false }])
    renderTab()
    expect(await screen.findByText('1 número ativo')).toBeTruthy()
    expect(screen.getByText('Órbita Tintas')).toBeTruthy()
    expect(screen.getByText('+55 41 99999-0000 · WABA 111 · Phone ID 222')).toBeTruthy()
    expect(screen.getAllByText('Conectada').length).toBeGreaterThan(0)
    const switches = screen.getAllByRole('switch', { name: 'Ativo' })
    expect(switches.map((item) => item.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    expect(screen.getByRole('button', { name: 'Ver detalhes de Órbita Tintas' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Alterar Órbita Tintas' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remover Pós-venda' })).toBeTruthy()
  })

  it('"Ver detalhes": modal com Informações (dados, registro, sem segredos) e Templates do número', async () => {
    mockGet([NUMBER])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalhes de Órbita Tintas' }))
    expect(await screen.findByText('2.000 destinatários por 24 h')).toBeTruthy()
    expect(screen.getByText('Alta')).toBeTruthy()
    expect(screen.getByText('O número já estava registrado na Cloud API por outro sistema.')).toBeTruthy()
    expect(screen.getAllByText('Configurado')).toHaveLength(2)
    fireEvent.click(screen.getByRole('tab', { name: /Templates/ }))
    expect(await screen.findByText('oferta_semana')).toBeTruthy()
  })

  it('F1 (ZC-81): coexistência — "Sincronizar de novo" só com settings.whatsapp.edit; só leitura vê o aviso', async () => {
    const coexistencia = { conectadoEm: new Date().toISOString(), podeSincronizar: true, contatos: { situacao: 'solicitada' as const, motivo: null, progresso: null, atualizadoEm: new Date().toISOString() }, historico: null }
    mockGet([{ ...NUMBER, origem: 'embedded_signup', coexistencia }])
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.edit')
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalhes de Órbita Tintas' }))
    expect(await screen.findByText('Você pode ver, mas não pedir a sincronização do app WhatsApp Business.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Sincronizar de novo/ })).toBeNull()
    cleanup()
    mocks.can.mockReturnValue(true)
    mocks.post.mockResolvedValue(ok({ number: { ...NUMBER, coexistencia } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalhes de Órbita Tintas' }))
    fireEvent.click(await screen.findByRole('button', { name: /Sincronizar de novo/ }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/n1/coexistence-sync`))
  })

  it('número desativado: a aba Templates do modal fica desabilitada com o aviso', async () => {
    mockGet([{ ...NUMBER, ativo: false }])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalhes de Órbita Tintas' }))
    expect(await screen.findByText('Número desativado: os templates só aparecem para números ativos.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /Templates/ }).hasAttribute('disabled')).toBe(true)
  })

  it('sem número: estado vazio com "Cadastrar manualmente", "Conectar com a Meta" e sem a aba Templates', async () => {
    mockGet([])
    renderTab()
    expect(await screen.findByText('Nenhum número cadastrado', { selector: 'p.text-heading-small' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cadastrar manualmente' })).toBeTruthy()
    // Integração Meta sem o App do Zaturno: o botão da Meta fica desabilitado com o motivo.
    const connect = await screen.findByRole('button', { name: 'Conectar com a Meta' })
    await waitFor(() => expect(screen.getByText('O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno.')).toBeTruthy())
    expect(connect.hasAttribute('disabled')).toBe(true)
    expect(screen.queryByRole('tab', { name: /Templates/ })).toBeNull()
  })

  it('sem permissão de edição: não oferece cadastrar, alterar nem remover', async () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.edit')
    mockGet([NUMBER])
    renderTab()
    await screen.findByText('Órbita Tintas')
    expect(screen.queryByRole('button', { name: 'Cadastrar manualmente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Conectar com a Meta' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Alterar Órbita Tintas' })).toBeNull()
    expect(screen.getByText('Você pode ver, mas não cadastrar nem alterar os números da empresa.')).toBeTruthy()
  })

  it('sem settings.whatsapp.select: interruptor desabilitado com o aviso', async () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.select')
    mockGet([NUMBER])
    renderTab()
    const toggle = await screen.findByRole('switch', { name: 'Ativo' })
    expect(toggle.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Você pode ver, mas não ativar ou desativar os números da empresa.')).toBeTruthy()
  })

  it('desativar pede confirmação; confirmado, o interruptor muda na hora e grava pela rota active', async () => {
    mockGet([NUMBER])
    mocks.put.mockResolvedValue(ok({ number: { ...NUMBER, ativo: false } }))
    renderTab()
    fireEvent.click(await screen.findByRole('switch', { name: 'Ativo' }))
    expect(await screen.findByText('Desativar o número?')).toBeTruthy()
    expect(mocks.put).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Desativar' }))
    })
    expect(mocks.put).toHaveBeenCalledWith(`${BASE}/n1/active`, { ativo: false })
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Ativo' }).getAttribute('aria-checked')).toBe('false'))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Número desativado.'))
  })

  it('ativar falhando volta o interruptor e avisa', async () => {
    mockGet([{ ...NUMBER, ativo: false }])
    mocks.put.mockRejectedValue(axiosError(500, { error: 'falhou' }))
    renderTab()
    await act(async () => {
      fireEvent.click(await screen.findByRole('switch', { name: 'Ativo' }))
    })
    await waitFor(() => expect(mocks.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Ativo' }).getAttribute('aria-checked')).toBe('false'))
  })

  it('cadastra mais um número pelo diálogo (POST com o rótulo)', async () => {
    mockGet([NUMBER])
    mocks.post.mockResolvedValue(ok({ number: SECOND }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar manualmente' }))
    fireEvent.change(screen.getByLabelText('Rótulo (opcional)'), { target: { value: 'Pós-venda' } })
    fireEvent.change(screen.getByLabelText('WABA ID'), { target: { value: '555' } })
    fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '444' } })
    fireEvent.change(screen.getByLabelText('App ID'), { target: { value: '333' } })
    fireEvent.change(screen.getByLabelText('App Secret'), { target: { value: 'segredo' } })
    fireEvent.change(screen.getByLabelText('Token de acesso'), { target: { value: 'EAAG' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e cadastrar' }))
    })
    await waitFor(() => expect(mocks.post).toHaveBeenCalled())
    expect(mocks.post).toHaveBeenCalledWith(BASE, { rotulo: 'Pós-venda', wabaId: '555', phoneNumberId: '444', appId: '333', accessToken: 'EAAG', appSecret: 'segredo', twoStepPin: '' })
    expect(mocks.success).toHaveBeenCalledWith('Número cadastrado e validado na Meta.')
  })

  it('recusa da Meta (422) marca o campo apontado', async () => {
    mockGet([])
    mocks.post.mockRejectedValue(axiosError(422, { error: 'Token recusado pela Meta', code: 'TOKEN_INVALID', details: { fieldErrors: [{ field: 'accessToken', reason: 'Token recusado pela Meta' }] } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar manualmente' }))
    for (const [label, value] of [['WABA ID', '1'], ['Phone number ID', '2'], ['App ID', '3'], ['App Secret', 's'], ['Token de acesso', 't']] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e cadastrar' }))
    })
    await waitFor(() => expect(screen.getByLabelText('Token de acesso').getAttribute('aria-invalid')).toBe('true'))
    expect(mocks.error).toHaveBeenCalledWith('Token recusado pela Meta')
  })

  it('alterar: WABA e Phone ID somente leitura, segredo vazio mantém o atual (PUT no número)', async () => {
    mockGet([NUMBER])
    mocks.put.mockResolvedValue(ok({ number: { ...NUMBER, rotulo: 'Loja' } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Alterar Órbita Tintas' }))
    expect(screen.getByLabelText('Phone number ID').hasAttribute('readonly')).toBe(true)
    expect(screen.getByLabelText('WABA ID').hasAttribute('readonly')).toBe(true)
    fireEvent.change(screen.getByLabelText('Rótulo (opcional)'), { target: { value: 'Loja' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Validar e salvar' }))
    })
    await waitFor(() => expect(mocks.put).toHaveBeenCalled())
    expect(mocks.put.mock.calls[0]![0]).toBe(`${BASE}/n1`)
    expect(mocks.put.mock.calls[0]![1]).toMatchObject({ rotulo: 'Loja', phoneNumberId: '222', accessToken: '' })
  })

  it('confirmação de leitura no modal: escolher outro modo salva na hora, por número', async () => {
    mockGet([NUMBER])
    mocks.put.mockResolvedValue(ok({ number: { ...NUMBER, confirmacaoLeitura: 'ao_abrir' } }))
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver detalhes de Órbita Tintas' }))
    const option = await screen.findByRole('radio', { name: /Ao abrir a conversa/ })
    await act(async () => {
      fireEvent.click(option)
    })
    expect(mocks.put).toHaveBeenCalledWith(`${BASE}/n1/read-receipt`, { confirmacaoLeitura: 'ao_abrir', digitando: false })
    await waitFor(() => expect(screen.getByRole('radio', { name: /Ao abrir a conversa/ }).getAttribute('aria-checked')).toBe('true'))
  })
})

describe('aba WhatsApp — templates', () => {
  it('lista os templates do número e abre o formulário de novo template', async () => {
    mockGet([NUMBER])
    renderTab('templates')
    expect(await screen.findByText('oferta_semana')).toBeTruthy()
    expect(screen.getByText('aviso_entrega')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: /Novo template/ })[0]!)
    expect(tabRouter.routerPush).toHaveBeenCalledWith(expect.stringMatching(/^\/orbita\/configuracoes\/whatsapp\/templates\/novo/))
  })

  it('com vários números ativos, o seletor troca a WABA dos templates', async () => {
    mockGet([NUMBER, SECOND])
    renderTab('templates')
    expect(await screen.findByText('oferta_semana')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /^Pós-venda/ }))
    expect(await screen.findByText('pos_venda')).toBeTruthy()
  })

  it('sem permissão de templates: sem "Novo template" e "Sincronizar" desabilitado', async () => {
    mocks.can.mockImplementation((key: string) => key !== 'settings.whatsapp.templates')
    mockGet([NUMBER])
    renderTab('templates')
    await screen.findByText('oferta_semana')
    expect(screen.queryByRole('button', { name: /Novo template/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Sincronizar/ }).hasAttribute('disabled')).toBe(true)
  })

  it('trocar de sub-aba navega para o caminho dela (ZC-27)', async () => {
    mockGet([NUMBER])
    renderTab('meta')
    fireEvent.click(await screen.findByRole('tab', { name: /Templates/ }))
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/templates')
    expect(await screen.findByText('oferta_semana')).toBeTruthy()
  })

  it('Templates sem número ativo, ou o caminho antigo /numero, redirecionam para Números da empresa (/meta); ?aba=templates vai para Templates', async () => {
    mockGet([{ ...NUMBER, ativo: false }])
    renderTab('templates')
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/meta'))
    cleanup()
    mockGet([NUMBER])
    renderTab('numero')
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/meta'))
    cleanup()
    renderTab(null, '?aba=templates')
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/templates'))
  })

  it('R1 (ZC-47): /whatsapp e /numeros levam a /meta; Templates e Custos ficam dentro da aba Meta API; WhatsApp Web em /web', async () => {
    mockGet([NUMBER])
    renderTab(null)
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/meta'))
    cleanup()
    renderTab('numeros')
    await waitFor(() => expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/meta'))
    cleanup()
    for (const sub of ['templates', 'custos']) {
      renderTab(sub)
      const channel = await screen.findByRole('tab', { name: /Meta API/ })
      expect(channel.getAttribute('aria-selected')).toBe('true')
      expect(screen.getByRole('tab', { name: /WhatsApp Web/ }).getAttribute('aria-selected')).toBe('false')
      expect(screen.getByRole('tab', { name: /Números da empresa/ })).toBeTruthy()
      cleanup()
    }
    renderTab('meta')
    fireEvent.click(await screen.findByRole('tab', { name: /WhatsApp Web/ }))
    expect(tabRouter.replace).toHaveBeenCalledWith('/orbita/configuracoes/whatsapp/web')
    cleanup()
    renderTab('web')
    expect((await screen.findByRole('tab', { name: /WhatsApp Web/ })).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('Nenhuma instância de WhatsApp Web')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: /Números da empresa/ })).toBeNull()
  })
})
