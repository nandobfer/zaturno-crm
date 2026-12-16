/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../../helpers/framer-motion'

/**
 * Botão "Conectar com a Meta" (Cadastro incorporado, ZC-81): SDK carregado só aqui com os valores da integração,
 * `FB.login` com o `extras` literal, code + ids da mensagem da Meta para o servidor, só WABA recusado no cliente,
 * cancelamento com "Tentar de novo", PIN de duas etapas e abertura pelo link `?conectar=meta`.
 */

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(), success: vi.fn(), error: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  const api = { get: mocks.get, post: mocks.post, put: vi.fn(), delete: mocks.delete }
  return { ...actual, default: api, api }
})
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error, info: vi.fn() } }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'orbita' }))

import { EmbeddedSignupButton } from '@/features/settings/components/whatsapp/embedded-signup/EmbeddedSignupButton'
import { resetFacebookSdk } from '@/features/settings/components/whatsapp/embedded-signup/useFacebookSdk'
import { EMBEDDED_SIGNUP_EXTRAS } from '@/features/settings/components/whatsapp/embedded-signup/embedded-signup-message'

const BASE = '/orbita/settings/whatsapp/numbers'
const NO_EVENT = 'A janela da Meta foi encerrada sem concluir e a Meta não informou o motivo. Nada foi conectado.'
const CONFIG = { disponivel: true, appId: '1452304480322386', configId: '1471217707689297', sdkVersion: 'v27.0', motivo: null }
const NUMBER = { id: 'n9', titulo: 'Acme', rotulo: null, ativo: true, wabaId: '111', phoneNumberId: '222', appId: CONFIG.appId, displayPhoneNumber: '+55 41 4000-0000', verifiedName: 'Acme', situacao: 'conectada', situacaoMotivo: null, qualidade: 'GREEN', limiteTier: 'TIER_1K', origem: 'embedded_signup', coexistencia: null, accessTokenConfigurado: true, appSecretConfigurado: true, cloudApiRegistration: null, confirmacaoLeitura: 'nao_enviar', digitando: false, verificadoEm: null, updatedAt: '2026-12-01T00:00:00.000Z' }
const ok = <T,>(data: T) => ({ data: { success: true, data } })
const axiosError = (status: number, body: Record<string, unknown>) =>
  new AxiosError('erro', String(status), undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: { success: false, ...body } })

type LoginCallback = (response: { authResponse: { code?: string } | null }) => void
const fb = { init: vi.fn(), login: vi.fn() }

function renderButton() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <EmbeddedSignupButton />
    </QueryClientProvider>,
  )
}

const metaMessage = (event: string, data: Record<string, unknown>, origin = 'https://www.facebook.com', source: object | null = null) =>
  act(() => {
    const message = new MessageEvent('message', { origin, data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event, data }) })
    if (source) Object.defineProperty(message, 'source', { value: source })
    window.dispatchEvent(message)
  })

async function launch() {
  const button = await screen.findByRole('button', { name: 'Conectar com a Meta' })
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
  fireEvent.click(button)
  return fb.login.mock.calls.at(-1)![0] as LoginCallback
}

const originalOpen = window.open
/** O SDK abre a janela da Meta pelo `window.open` dentro do `FB.login`: cada tentativa ganha uma janela própria. */
function capturePopups() {
  const popupA = { name: 'popup-A' }
  const popupB = { name: 'popup-B' }
  const popups: object[] = [popupA, popupB]
  window.open = vi.fn(() => popups.shift() as unknown as Window) as typeof window.open
  fb.login.mockImplementation(() => {
    window.open('https://www.facebook.com/v27.0/dialog/oauth')
  })
  return { popupA, popupB }
}

beforeEach(() => {
  vi.clearAllMocks()
  fb.login.mockReset()
  window.open = originalOpen
  resetFacebookSdk()
  window.FB = fb as unknown as typeof window.FB
  window.history.replaceState(null, '', '/orbita/configuracoes/whatsapp/meta')
  mocks.get.mockImplementation(async (url: string) => {
    if (url === `${BASE}/embedded-signup`) return ok({ config: CONFIG, link: '/orbita/configuracoes/whatsapp/meta?conectar=meta', orientacao: [] })
    throw new Error(`GET inesperado: ${url}`)
  })
  mocks.post.mockResolvedValue(ok({ number: NUMBER }))
})
afterEach(() => {
  cleanup()
  delete window.FB
  delete window.fbAsyncInit
  document.getElementById('facebook-jssdk')?.remove()
})

describe('Conectar com a Meta', () => {
  it('carrega o SDK uma vez (tag facebook-jssdk) e só habilita o botão depois do FB.init com o App ID e a versão da integração', async () => {
    delete window.FB
    // O happy-dom não baixa scripts: a tag fica no DOM como se tivesse carregado, e o SDK "chega" pelo fbAsyncInit.
    const settings = (window as unknown as { happyDOM?: { settings: { handleDisabledFileLoadingAsSuccess: boolean } } }).happyDOM?.settings
    if (settings) settings.handleDisabledFileLoadingAsSuccess = true
    renderButton()
    const button = await screen.findByRole('button', { name: 'Conectar com a Meta' })
    await waitFor(() => expect(document.getElementById('facebook-jssdk')?.getAttribute('src')).toBe('https://connect.facebook.net/en_US/sdk.js'))
    expect(button.hasAttribute('disabled')).toBe(true)
    window.FB = fb as unknown as typeof window.FB
    act(() => window.fbAsyncInit!())
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false))
    expect(fb.init).toHaveBeenCalledWith({ appId: CONFIG.appId, autoLogAppEvents: true, xfbml: true, version: 'v27.0' })
    expect(document.querySelectorAll('#facebook-jssdk')).toHaveLength(1)
  })

  it('FB.login com o config_id da integração, response_type code e o extras literal; code + ids vão ao servidor', async () => {
    renderButton()
    const callback = await launch()
    expect(fb.login).toHaveBeenCalledWith(expect.any(Function), { config_id: CONFIG.configId, response_type: 'code', override_default_response_type: true, extras: EMBEDDED_SIGNUP_EXTRAS })
    // ZC-86: a coexistência com o app WhatsApp Business é pedida à Meta (v4: opt-in pelo featureType).
    expect(fb.login.mock.calls[0][1].extras).toMatchObject({ version: 'v4', featureType: 'whatsapp_business_app_onboarding' })
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' })
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup`, { code: 'AQD-code', wabaId: '111', phoneNumberId: '222', evento: 'FINISH', rotulo: '' }))
    expect(await screen.findByText('O número já envia e recebe pelo Atendimento e pelas campanhas.')).toBeTruthy()
    expect(mocks.success).toHaveBeenCalledWith('Número conectado.')
  })

  it('a mensagem da Meta pode chegar depois do callback (espera curta) e de outra origem é ignorada', async () => {
    renderButton()
    const callback = await launch()
    await metaMessage('FINISH', { phone_number_id: '999', waba_id: '888' }, 'https://evil.example.com')
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    await metaMessage('FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', { phone_number_id: '222', waba_id: '111' }, 'https://web.facebook.com')
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup`, expect.objectContaining({ wabaId: '111', phoneNumberId: '222', evento: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' })))
  })

  it('só WABA (FINISH_ONLY_WABA): não chama o servidor e oferece "Tentar de novo"', async () => {
    renderButton()
    const callback = await launch()
    await metaMessage('FINISH_ONLY_WABA', { waba_id: '111' })
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    expect(await screen.findByText('A conta do WhatsApp Business foi criada, mas nenhum número foi adicionado. Adicione um número no fluxo e conecte de novo.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    expect(mocks.post).not.toHaveBeenCalledWith(`${BASE}/embedded-signup`, expect.anything())
  })

  it('cancelamento: mensagem com a etapa, registro no servidor e "Tentar de novo" reabre a Meta', async () => {
    const { popupA } = capturePopups()
    renderButton()
    const callback = await launch()
    await metaMessage('CANCEL', { current_step: 'PHONE_NUMBER_SETUP' }, undefined, popupA)
    act(() => callback({ authResponse: null }))
    expect(await screen.findByText('Você saiu do cadastro da Meta na etapa "PHONE_NUMBER_SETUP". Nada foi conectado.')).toBeTruthy()
    await waitFor(() =>
      expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup/events`, {
        evento: 'CANCEL', currentStep: 'PHONE_NUMBER_SETUP', errorId: null, errorMessage: null, sessionId: null, coexistenciaPedida: true, tardio: false, ocorridoEm: expect.any(String),
      }),
    )
    const retry = screen.getByRole('button', { name: 'Tentar de novo' })
    // No diálogo, o botão da Meta tem o tamanho padrão (h-9), como o "Cancelar".
    expect(retry.classList.contains('h-9')).toBe(true)
    expect(retry.classList.contains('h-8')).toBe(false)
    fireEvent.click(retry)
    expect(fb.login).toHaveBeenCalledTimes(2)
  })

  it('ZC-86: sem mensagem da Meta, registra SEM_EVENTO e o aviso não culpa a pessoa', async () => {
    renderButton()
    const callback = await launch()
    act(() => callback({ authResponse: null }))
    expect(await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByText(/Você fechou/)).toBeNull()
    expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup/events`, expect.objectContaining({ evento: 'SEM_EVENTO', coexistenciaPedida: true, tardio: false }))
    expect(Object.keys(mocks.post.mock.calls[0][1]).sort()).toEqual(['coexistenciaPedida', 'currentStep', 'errorId', 'errorMessage', 'evento', 'ocorridoEm', 'sessionId', 'tardio'])
  })

  it('ZC-86: mensagem da Meta depois da espera curta ainda é registrada e atualiza o aviso com o ID da sessão', async () => {
    renderButton()
    const callback = await launch()
    act(() => callback({ authResponse: null }))
    await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })
    await metaMessage('CANCEL', { current_step: 'PHONE_NUMBER_SETUP', error_message: 'Número já usado', session_id: 'sess-meta-1' })
    expect(await screen.findByText('O cadastro foi interrompido na etapa "PHONE_NUMBER_SETUP": Número já usado. Tente de novo.')).toBeTruthy()
    expect(screen.getByText('sess-meta-1').closest('p')?.textContent).toBe('ID da sessão na Meta (para o suporte): sess-meta-1')
    expect(mocks.post).toHaveBeenLastCalledWith(
      `${BASE}/embedded-signup/events`,
      expect.objectContaining({ evento: 'CANCEL', currentStep: 'PHONE_NUMBER_SETUP', errorMessage: 'Número já usado', sessionId: 'sess-meta-1', tardio: true }),
    )
    // Só uma vez por tentativa.
    await metaMessage('ERROR', { error_message: 'outro' })
    expect(mocks.post.mock.calls.filter(([url]) => url === `${BASE}/embedded-signup/events`)).toHaveLength(2)
  })

  it('ZC-86: depois de "Tentar de novo", a mensagem tardia da tentativa anterior é descartada', async () => {
    const { popupA, popupB } = capturePopups()
    renderButton()
    const callback = await launch()
    act(() => callback({ authResponse: null }))
    await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(fb.login).toHaveBeenCalledTimes(2)
    await metaMessage('CANCEL', { error_message: 'tardia', session_id: 'velha' }, undefined, popupA)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(mocks.post.mock.calls.filter(([url]) => url === `${BASE}/embedded-signup/events`)).toHaveLength(1)
    expect(screen.queryByText(/tardia/)).toBeNull()
    expect(await screen.findByText('Conclua o cadastro na janela da Meta.')).toBeTruthy()
    // A janela de B continua valendo.
    const callbackB = fb.login.mock.calls.at(-1)![0] as LoginCallback
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' }, undefined, popupB)
    act(() => callbackB({ authResponse: { code: 'AQD-code' } }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup`, expect.objectContaining({ wabaId: '111', phoneNumberId: '222' })))
  })

  it('F1: a mensagem atrasada da janela da tentativa anterior não vira o diagnóstico da próxima', async () => {
    const popupA = { name: 'popup-A' }
    const popupB = { name: 'popup-B' }
    const popups = [popupA, popupB]
    const originalOpen = window.open
    window.open = vi.fn(() => popups.shift() as unknown as Window) as typeof window.open
    fb.login.mockImplementation(() => {
      window.open('https://www.facebook.com/v27.0/dialog/oauth')
    })
    try {
      renderButton()
      const callbackA = await launch()
      act(() => callbackA({ authResponse: null }))
      await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })
      fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
      const callbackB = fb.login.mock.calls.at(-1)![0] as LoginCallback
      await metaMessage('CANCEL', { current_step: 'VELHA', error_message: 'da tentativa A', session_id: 'sess-A' }, undefined, popupA)
      act(() => callbackB({ authResponse: null }))
      await metaMessage('CANCEL', { current_step: 'PHONE_NUMBER_SETUP', session_id: 'sess-B' }, undefined, popupB)
      expect(await screen.findByText('Você saiu do cadastro da Meta na etapa "PHONE_NUMBER_SETUP". Nada foi conectado.')).toBeTruthy()
      expect(screen.getByText('sess-B')).toBeTruthy()
      expect(screen.queryByText(/sess-A|tentativa A/)).toBeNull()
      const events = mocks.post.mock.calls.filter(([url]) => url === `${BASE}/embedded-signup/events`).map(([, body]) => body)
      expect(events).toEqual([expect.objectContaining({ evento: 'SEM_EVENTO' }), expect.objectContaining({ evento: 'CANCEL', currentStep: 'PHONE_NUMBER_SETUP', sessionId: 'sess-B', tardio: false })])
    } finally {
      window.open = originalOpen
      fb.login.mockReset()
    }
  })

  it('F5/F6: tentativa sem janela identificada → a recuperação abre uma aba nova; a resposta atrasada de A fica na aba antiga e B conclui', async () => {
    const newTab = { opener: {} as unknown }
    const open = vi.fn(() => newTab as unknown as Window)
    renderButton()
    const callbackA = await launch()
    act(() => callbackA({ authResponse: null }))
    await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    // A janela de A não foi identificada: a Meta não reabre nesta aba.
    expect(fb.login).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/Abra a conexão numa nova aba para conectar de novo com segurança/)).toBeTruthy()
    window.open = open as typeof window.open
    fireEvent.click(screen.getByRole('button', { name: 'Abrir numa nova aba' }))
    // Contexto de navegação independente: a janela de A só conhece esta aba (o opener dela), nunca a nova.
    expect(open).toHaveBeenCalledWith(expect.any(String), '_blank')
    const opened = new URL((open.mock.calls[0] as unknown as [string])[0])
    // A aba nova abre a tela de WhatsApp da mesma empresa, com o diálogo pedido pela URL.
    expect(opened.origin).toBe(window.location.origin)
    expect(opened.pathname).toBe('/orbita/configuracoes/whatsapp/meta')
    expect(opened.searchParams.get('conectar')).toBe('meta')
    expect(newTab.opener).toBeNull()
    expect(await screen.findByText('A conexão continua na nova aba. Conclua por lá; esta aba não recebe mais respostas da Meta.')).toBeTruthy()
    // Depois da recuperação e antes do FINISH de B, chega o CANCEL atrasado de A — na aba antiga, onde é ignorado.
    await metaMessage('CANCEL', { current_step: 'VELHA', error_message: 'da tentativa A', session_id: 'sess-A' })
    expect(screen.queryByText(/sess-A|tentativa A|VELHA/)).toBeNull()
    expect(mocks.post.mock.calls.filter(([url]) => url === `${BASE}/embedded-signup/events`)).toHaveLength(1)
    // A aba antiga não reabre a Meta.
    fireEvent.click(screen.getAllByRole('button', { name: 'Conectar com a Meta', hidden: true })[0])
    expect(fb.login).toHaveBeenCalledTimes(1)
    // Aba nova (contexto novo, sem a janela de A), na URL que o botão abriu: o diálogo abre sozinho, sem chamar a Meta.
    cleanup()
    window.open = originalOpen
    window.history.replaceState(null, '', `${opened.pathname}${opened.search}`)
    renderButton()
    const dialog = await screen.findByRole('dialog')
    expect(fb.login).toHaveBeenCalledTimes(1)
    // B começa pelo botão dentro do diálogo e conclui com a própria mensagem.
    const inDialog = within(dialog).getByRole('button', { name: 'Conectar com a Meta' })
    await waitFor(() => expect(inDialog.hasAttribute('disabled')).toBe(false))
    fireEvent.click(inDialog)
    expect(fb.login).toHaveBeenCalledTimes(2)
    const callbackB = fb.login.mock.calls.at(-1)![0] as LoginCallback
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' })
    act(() => callbackB({ authResponse: { code: 'AQD-code-B' } }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup`, { code: 'AQD-code-B', wabaId: '111', phoneNumberId: '222', evento: 'FINISH', rotulo: '' }))
  })

  it('F6: nova aba bloqueada pelo navegador → motivo visível e a aba atual continua sem reabrir a Meta', async () => {
    renderButton()
    const callbackA = await launch()
    act(() => callbackA({ authResponse: null }))
    await screen.findByText(NO_EVENT, undefined, { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    window.open = vi.fn(() => null) as typeof window.open
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir numa nova aba' }))
    expect(await screen.findByText('O navegador bloqueou a nova aba. Libere as janelas pop-up deste site e tente de novo.')).toBeTruthy()
    expect(fb.login).toHaveBeenCalledTimes(1)
  })

  it('F4 (rodada 2): PIN em JSON dentro da mensagem da Meta não sai no corpo enviado', async () => {
    renderButton()
    const callback = await launch()
    await metaMessage('ERROR', { error_message: 'Falhou com {"pin":"135790"}', session_id: 's1' })
    act(() => callback({ authResponse: null }))
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup/events`, expect.objectContaining({ evento: 'ERROR', errorMessage: 'Falhou com {"pin":[removido]}' })))
    expect(JSON.stringify(mocks.post.mock.calls)).not.toContain('135790')
  })

  it('F2: só WABA com o callback sem code também é registrado (CONCLUIDO_SEM_CODE)', async () => {
    renderButton()
    const callback = await launch()
    await metaMessage('FINISH_ONLY_WABA', { waba_id: '111' })
    act(() => callback({ authResponse: null }))
    expect(await screen.findByText('A conta do WhatsApp Business foi criada, mas nenhum número foi adicionado. Adicione um número no fluxo e conecte de novo.')).toBeTruthy()
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup/events`, expect.objectContaining({ evento: 'CONCLUIDO_SEM_CODE', tardio: false })))
  })

  it('falha numa etapa: marca a etapa e mostra a mensagem do servidor', async () => {
    mocks.post.mockRejectedValueOnce(axiosError(422, { error: 'Registro na API de Nuvem: O número está em uso no app WhatsApp.', code: 'PHONE_NUMBER_IN_USE_ON_WHATSAPP_APP', details: { etapa: 'registro' } }))
    renderButton()
    const callback = await launch()
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' })
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    expect(await screen.findByText('Registro na API de Nuvem: O número está em uso no app WhatsApp.')).toBeTruthy()
    expect(screen.getByText('Registro na API de Nuvem').closest('li')?.getAttribute('data-mark')).toBe('falhou')
    expect(screen.getByText('Autorização da Meta').closest('li')?.getAttribute('data-mark')).toBe('ok')
  })

  it('D1: PIN de duas etapas pedido pelo servidor conclui pela rota da sessão', async () => {
    mocks.post.mockRejectedValueOnce(axiosError(409, { error: 'Informe o PIN', code: 'TWO_STEP_PIN_REQUIRED', details: { etapa: 'registro', sessaoId: 'sess1' } }))
    renderButton()
    const callback = await launch()
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' })
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    const pin = await screen.findByLabelText('PIN de duas etapas')
    fireEvent.change(pin, { target: { value: '135790' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    })
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(`${BASE}/embedded-signup/sess1/pin`, { twoStepPin: '135790' }))
    expect(await screen.findByText('O número já envia e recebe pelo Atendimento e pelas campanhas.')).toBeTruthy()
  })

  it('F2: esperando a Meta dá para cancelar; o callback que chega depois é ignorado', async () => {
    renderButton()
    const callback = await launch()
    expect(await screen.findByText('Conclua o cadastro na janela da Meta.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByRole('button', { name: 'Conectar com a Meta', hidden: false })).toBeTruthy()
    await metaMessage('FINISH', { phone_number_id: '222', waba_id: '111' })
    act(() => callback({ authResponse: { code: 'AQD-code' } }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(mocks.post).not.toHaveBeenCalled()
    expect(screen.queryByText('Conectando o número…')).toBeNull()
  })

  it('F2: esperando a Meta o diálogo fecha pelo Escape', async () => {
    renderButton()
    await launch()
    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('F2: FB.login lançando (popup bloqueado) mostra o aviso e "Tentar de novo"', async () => {
    fb.login.mockImplementationOnce(() => {
      throw new Error('popup bloqueado')
    })
    renderButton()
    await launch()
    expect(await screen.findByText('Não foi possível abrir a janela da Meta. Libere as janelas pop-up deste site e tente de novo.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
  })

  it('F5: link com a integração indisponível mostra o motivo dentro do diálogo', async () => {
    const motivo = 'O Cadastro incorporado ainda não foi configurado pelo administrador do Zaturno.'
    mocks.get.mockResolvedValue(ok({ config: { disponivel: false, appId: null, configId: null, sdkVersion: 'v27.0', motivo }, link: '', orientacao: [] }))
    window.history.replaceState(null, '', '/orbita/configuracoes/whatsapp/meta?conectar=meta')
    renderButton()
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.textContent).toContain(motivo))
  })

  it('F5: falha ao consultar a configuração também explica no diálogo', async () => {
    mocks.get.mockRejectedValue(axiosError(500, { error: 'falhou' }))
    window.history.replaceState(null, '', '/orbita/configuracoes/whatsapp/meta?conectar=meta')
    renderButton()
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(dialog.textContent).toContain('Não foi possível consultar a configuração do Cadastro incorporado.'))
  })

  it('link do assistente (?conectar=meta) abre o diálogo e some da URL', async () => {
    window.history.replaceState(null, '', '/orbita/configuracoes/whatsapp/meta?conectar=meta')
    renderButton()
    const dialog = await screen.findByRole('dialog')
    expect(window.location.search).toBe('')
    // Cabeçalho em sm (h-8, igual a "Cadastrar manualmente"); no diálogo, tamanho padrão (h-9).
    const inDialog = within(dialog).getByRole('button', { name: 'Conectar com a Meta' })
    expect(inDialog.classList.contains('h-9')).toBe(true)
    expect(inDialog.classList.contains('h-8')).toBe(false)
    const header = screen.getAllByRole('button', { name: 'Conectar com a Meta', hidden: true }).find((b) => !dialog.contains(b))!
    expect(header.classList.contains('h-8')).toBe(true)
    expect(fb.login).not.toHaveBeenCalled()
  })
})
