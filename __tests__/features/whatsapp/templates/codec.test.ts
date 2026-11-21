import { describe, expect, it } from 'vitest'
import { decodeMetaComponents, formToMetaComponents } from '@/features/whatsapp/templates/codec'
import { templateFormSchema } from '@/features/settings/schemas/whatsapp-template.schema'

describe('codec dos templates (formulário ↔ components da Meta)', () => {
  it('formulário completo vira os components da Meta com exemplos em ordem, e volta igual', () => {
    const form = templateFormSchema.parse({
      name: 'oferta_safra', category: 'MARKETING', headerType: 'TEXT', headerText: 'Oi {{1}}', headerExample: 'Ana',
      body: 'Olá {{1}}, a {{2}} chegou.', bodyExamples: ['Ana', 'Safra'], footer: 'Zaturno',
      buttons: [
        { id: 'b1', type: 'QUICK_REPLY', text: 'Quero' },
        { id: 'b2', type: 'URL', text: 'Ver', url: 'https://x.com/{{1}}', urlExample: 'https://x.com/oferta' },
      ],
    })
    const components = formToMetaComponents(form)
    expect(components).toEqual([
      { type: 'HEADER', format: 'TEXT', text: 'Oi {{1}}', example: { header_text: ['Ana'] } },
      { type: 'BODY', text: 'Olá {{1}}, a {{2}} chegou.', example: { body_text: [['Ana', 'Safra']] } },
      { type: 'FOOTER', text: 'Zaturno' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Quero' }, { type: 'URL', text: 'Ver', url: 'https://x.com/{{1}}', example: ['https://x.com/oferta'] }] },
    ])
    expect(decodeMetaComponents(components)).toEqual({
      header: { format: 'TEXT', text: 'Oi {{1}}', examples: { '1': 'Ana' } },
      body: { text: 'Olá {{1}}, a {{2}} chegou.', examples: { '1': 'Ana', '2': 'Safra' } },
      footer: 'Zaturno',
      buttons: [{ type: 'QUICK_REPLY', text: 'Quero' }, { type: 'URL', text: 'Ver', url: 'https://x.com/{{1}}', example: 'https://x.com/oferta' }],
    })
  })

  it('autenticação usa o texto fixo da Meta: recomendação, validade e botão de copiar código', () => {
    const form = templateFormSchema.parse({ name: 'codigo', category: 'AUTHENTICATION', authCodeExpirationMinutes: 10, authButtonText: 'Copiar' })
    expect(formToMetaComponents(form)).toEqual([
      { type: 'BODY', add_security_recommendation: true },
      { type: 'FOOTER', code_expiration_minutes: 10 },
      { type: 'BUTTONS', buttons: [{ type: 'OTP', otp_type: 'COPY_CODE', text: 'Copiar' }] },
    ])
  })

  it('cabeçalho de mídia guarda só a URL de exemplo pública; components estranhos não quebram', () => {
    expect(decodeMetaComponents([{ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['https://cdn/x.png'] } }]).header).toEqual({ format: 'IMAGE', exampleUrl: 'https://cdn/x.png' })
    expect(decodeMetaComponents([{ type: 'HEADER', format: 'VIDEO', example: { header_handle: ['4::aGFuZGxl'] } }]).header).toEqual({ format: 'VIDEO' })
    expect(decodeMetaComponents('x')).toEqual({ header: null, body: { text: '' }, footer: null, buttons: [] })
  })
})
