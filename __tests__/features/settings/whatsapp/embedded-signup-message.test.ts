import { describe, expect, it } from 'vitest'
import { EMBEDDED_SIGNUP_EXTRAS, parseEmbeddedSignupMessage } from '@/features/settings/components/whatsapp/embedded-signup/embedded-signup-message'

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

  it('extras do FB.login: literal da Meta (versão v4, setup todo nulo)', () => {
    expect(EMBEDDED_SIGNUP_EXTRAS).toEqual({
      version: 'v4',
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
