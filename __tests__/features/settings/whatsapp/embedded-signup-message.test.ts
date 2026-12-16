import { describe, expect, it } from 'vitest'
import {
  EMBEDDED_SIGNUP_EXTRAS,
  belongsToAttempt,
  embeddedSignupEndMessage,
  embeddedSignupReport,
  parseEmbeddedSignupMessage,
} from '@/features/settings/components/whatsapp/embedded-signup/embedded-signup-message'
import { maskSecrets, sanitizeDiagnosticText } from '@/features/whatsapp/embedded-signup/diagnostic'

/** Mensagens do Cadastro incorporado da Meta (ZC-81): só as origens do Facebook e o tipo WA_EMBEDDED_SIGNUP. */

const meta = (payload: unknown, origin = 'https://www.facebook.com') => ({ origin, data: JSON.stringify(payload) })
const signup = (event: string, data: Record<string, unknown>) => ({ type: 'WA_EMBEDDED_SIGNUP', event, data })

describe('parseEmbeddedSignupMessage', () => {
  it('FINISH nas duas origens do Facebook traz WABA ID e Phone Number ID', () => {
    const finish = signup('FINISH', { phone_number_id: '222', waba_id: '111' })
    expect(parseEmbeddedSignupMessage(meta(finish))).toEqual({ kind: 'finish', evento: 'FINISH', wabaId: '111', phoneNumberId: '222' })
    expect(parseEmbeddedSignupMessage(meta(finish, 'https://web.facebook.com'))).toEqual({ kind: 'finish', evento: 'FINISH', wabaId: '111', phoneNumberId: '222' })
  })

  it('coexistência (FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING) e só WABA (FINISH_ONLY_WABA)', () => {
    expect(parseEmbeddedSignupMessage(meta(signup('FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', { phone_number_id: '222', waba_id: '111' })))).toMatchObject({ kind: 'finish', evento: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' })
    expect(parseEmbeddedSignupMessage(meta(signup('FINISH_ONLY_WABA', { waba_id: '111' })))).toEqual({ kind: 'finish_only_waba', wabaId: '111' })
  })

  it('CANCEL com a etapa em que a pessoa saiu e ERROR com o motivo', () => {
    expect(parseEmbeddedSignupMessage(meta(signup('CANCEL', { current_step: 'PHONE_NUMBER_SETUP' })))).toEqual({ kind: 'cancel', currentStep: 'PHONE_NUMBER_SETUP', errorMessage: null, errorId: null, sessionId: null })
    expect(parseEmbeddedSignupMessage(meta(signup('ERROR', { error_message: 'Falhou', error_id: '524126', session_id: 's1' })))).toEqual({ kind: 'error', errorMessage: 'Falhou', errorId: '524126', sessionId: 's1' })
  })

  it('outra origem, JSON inválido, outro tipo ou evento desconhecido são ignorados', () => {
    expect(parseEmbeddedSignupMessage(meta(signup('FINISH', { phone_number_id: '222', waba_id: '111' }), 'https://evil.example.com'))).toBeNull()
    expect(parseEmbeddedSignupMessage({ origin: 'https://www.facebook.com', data: 'não é json' })).toBeNull()
    expect(parseEmbeddedSignupMessage(meta({ type: 'OUTRO', event: 'FINISH' }))).toBeNull()
    expect(parseEmbeddedSignupMessage(meta(signup('QUALQUER', {})))).toBeNull()
  })

  it('extras do FB.login: literal da Meta (versão v4, coexistência pedida pelo featureType, setup todo nulo)', () => {
    expect(EMBEDDED_SIGNUP_EXTRAS).toEqual({
      version: 'v4',
      featureType: 'whatsapp_business_app_onboarding',
      sessionInfoVersion: '3',
      setup: {
        business: { id: null, name: null, email: null, phone: { code: null, number: null }, website: null, address: { streetAddress1: null, streetAddress2: null, city: null, state: null, zipPostal: null, country: null }, timezone: null },
        phone: { displayName: null, category: null, description: null },
        preVerifiedPhone: { ids: null },
        solutionID: null,
        whatsAppBusinessAccount: { ids: null },
      },
    })
  })
})

describe('encerramento sem code (ZC-86)', () => {
  const NEUTRO = 'A janela da Meta foi encerrada sem concluir e a Meta não informou o motivo. Nada foi conectado.'
  const cancel = { kind: 'cancel' as const, currentStep: null, errorMessage: null, errorId: null, sessionId: null }
  const AT = new Date('2026-12-15T23:40:00.000Z')

  it('sem evento da Meta, o aviso não culpa a pessoa', () => {
    expect(embeddedSignupEndMessage(null)).toEqual({ mensagem: NEUTRO, sessaoMeta: null })
    expect(embeddedSignupEndMessage(null).mensagem).not.toContain('Você fechou')
    expect(embeddedSignupEndMessage(cancel)).toEqual({ mensagem: NEUTRO, sessaoMeta: null })
  })

  it('com evento, mostra a etapa ou a mensagem da Meta e o ID da sessão', () => {
    expect(embeddedSignupEndMessage({ ...cancel, currentStep: 'PHONE_NUMBER_SETUP', sessionId: 's1' })).toEqual({ mensagem: 'Você saiu do cadastro da Meta na etapa "PHONE_NUMBER_SETUP". Nada foi conectado.', sessaoMeta: 's1' })
    expect(embeddedSignupEndMessage({ ...cancel, errorMessage: 'Número inválido' }).mensagem).toBe('O cadastro foi interrompido: Número inválido. Tente de novo.')
    // F3: etapa e mensagem juntas quando a Meta manda as duas.
    expect(embeddedSignupEndMessage({ ...cancel, currentStep: 'PHONE_NUMBER_SETUP', errorMessage: 'Número inválido', sessionId: 's1' })).toEqual({
      mensagem: 'O cadastro foi interrompido na etapa "PHONE_NUMBER_SETUP": Número inválido. Tente de novo.',
      sessaoMeta: 's1',
    })
    expect(embeddedSignupEndMessage({ kind: 'error', errorMessage: 'Falhou', errorId: '524126', sessionId: 's2' })).toEqual({ mensagem: 'A Meta informou um erro no cadastro: Falhou Tente de novo.', sessaoMeta: 's2' })
  })

  it('conclusão na Meta sem code tem aviso próprio', () => {
    expect(embeddedSignupEndMessage({ kind: 'finish', evento: 'FINISH', wabaId: '1', phoneNumberId: '2' }).mensagem).toBe('A Meta concluiu o cadastro, mas não devolveu a autorização. Nada foi conectado. Tente de novo.')
  })

  it('registro: só os campos da Meta, coexistência pedida e se foi tardio', () => {
    expect(embeddedSignupReport(null, { tardio: false, ocorridoEm: AT })).toEqual({
      evento: 'SEM_EVENTO', currentStep: null, errorId: null, errorMessage: null, sessionId: null, coexistenciaPedida: true, tardio: false, ocorridoEm: '2026-12-15T23:40:00.000Z',
    })
    expect(embeddedSignupReport({ ...cancel, currentStep: 'PHONE_NUMBER_SETUP', errorMessage: 'm', errorId: 'e', sessionId: 's' }, { tardio: true, ocorridoEm: AT })).toEqual({
      evento: 'CANCEL', currentStep: 'PHONE_NUMBER_SETUP', errorId: 'e', errorMessage: 'm', sessionId: 's', coexistenciaPedida: true, tardio: true, ocorridoEm: '2026-12-15T23:40:00.000Z',
    })
    expect(embeddedSignupReport({ kind: 'error', errorMessage: 'm', errorId: 'e', sessionId: 's' }, { tardio: false, ocorridoEm: AT })).toMatchObject({ evento: 'ERROR', currentStep: null, errorMessage: 'm' })
    expect(embeddedSignupReport({ kind: 'finish', evento: 'FINISH', wabaId: '1', phoneNumberId: '2' }, { tardio: false, ocorridoEm: AT })).toMatchObject({ evento: 'CONCLUIDO_SEM_CODE' })
    expect(embeddedSignupReport({ kind: 'finish_only_waba', wabaId: '1' }, { tardio: false, ocorridoEm: AT })).toMatchObject({ evento: 'CONCLUIDO_SEM_CODE' })
  })

  it('F4/F5: segredo no texto da Meta sai mascarado e texto comprido é cortado sem perder o resto do registro', () => {
    const longo = `Falha ao validar. ${'x'.repeat(800)}`
    const report = embeddedSignupReport({ ...cancel, currentStep: 'P'.repeat(300), errorMessage: `Use o token EAAGm0PX4ZCpsBAxyz123456 e access_token=abc123 ${longo}`, sessionId: 's'.repeat(400) }, { tardio: false, ocorridoEm: AT })
    expect(report.errorMessage).not.toContain('EAAGm0PX4ZCpsBAxyz123456')
    expect(report.errorMessage).not.toContain('abc123')
    expect(report.errorMessage!.length).toBe(500)
    expect(report.currentStep!.length).toBe(120)
    expect(report.sessionId!.length).toBe(200)
    expect(report.evento).toBe('CANCEL')
  })
})

describe('máscara do diagnóstico', () => {
  it('mascara token, code, PIN, Bearer e sequências opacas; preserva o texto comum', () => {
    expect(maskSecrets('PIN 135790 recusado')).toBe('PIN [removido] recusado')
    expect(maskSecrets('code: AQDxyz')).toBe('code: [removido]')
    expect(maskSecrets('Authorization: Bearer abc.def')).toBe('Authorization: [removido]')
    expect(maskSecrets('ref a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6')).toBe('ref [removido]')
    expect(maskSecrets('Invalid token provided for phone setup (#131000)')).toBe('Invalid token provided for phone setup (#131000)')
    // F4 (rodada 2): campos entre aspas (JSON) e PIN solto.
    expect(maskSecrets('Falhou com {"pin":"135790"}')).toBe('Falhou com {"pin":[removido]}')
    expect(maskSecrets(`{'access_token': 'abc', "twoStepPin": 135790, "appSecret":"s3gr3d0"}`)).toBe(`{'access_token': [removido], "twoStepPin": [removido], "appSecret":[removido]}`)
    expect(maskSecrets('verificação 135790 recusada')).toBe('verificação [removido] recusada')
    expect(sanitizeDiagnosticText('   ')).toBeNull()
  })
})

describe('belongsToAttempt (F1)', () => {
  const velha = { name: 'A' }
  const atual = { name: 'B' }
  const win = (value: object) => value as unknown as Window

  it('com a janela da tentativa conhecida, só aceita a mensagem dela (ou de quadro dentro dela)', () => {
    const binding = { popup: atual, stale: new WeakSet<object>([velha]), ambiguous: false }
    expect(belongsToAttempt(win(atual), binding)).toBe(true)
    expect(belongsToAttempt(win({ top: atual }), binding)).toBe(true)
    expect(belongsToAttempt(win(velha), binding)).toBe(false)
    expect(belongsToAttempt(win({ name: 'desconhecida' }), binding)).toBe(false)
    expect(belongsToAttempt(null, binding)).toBe(false)
  })

  it('sem a janela: recusa janela encerrada; origem desconhecida só vale se nenhuma tentativa anterior ficou sem janela', () => {
    const stale = new WeakSet<object>([velha])
    expect(belongsToAttempt(win(velha), { popup: null, stale, ambiguous: false })).toBe(false)
    expect(belongsToAttempt(win({ top: velha }), { popup: null, stale, ambiguous: false })).toBe(false)
    expect(belongsToAttempt(null, { popup: null, stale, ambiguous: false })).toBe(true)
    expect(belongsToAttempt(win({ name: 'desconhecida' }), { popup: null, stale, ambiguous: false })).toBe(true)
    expect(belongsToAttempt(null, { popup: null, stale, ambiguous: true })).toBe(false)
    expect(belongsToAttempt(win({ name: 'desconhecida' }), { popup: null, stale, ambiguous: true })).toBe(false)
  })
})
