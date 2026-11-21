import { describe, expect, it } from 'vitest'
import { authenticationPreview, templateToForm } from '@/features/settings/components/whatsapp/template-form/template-form-mapping'
import type { WhatsAppTemplateDto } from '@/features/settings/types'

const base: WhatsAppTemplateDto = {
  templateId: 't1', wabaId: 'w', isGlobalWaba: false, name: 'oferta', language: 'pt_BR', category: 'MARKETING', status: 'APPROVED', rejectedReason: null, qualityScore: null,
  header: { format: 'TEXT', text: 'Olá {{1}}', examples: { '1': 'Maria' } }, body: { text: 'Sua cotação {{1}} está pronta.', examples: { '1': 'CT-1' } }, footer: 'Rodapé',
  buttons: [{ type: 'URL', text: 'Ver', url: 'https://a.com/{{1}}', example: 'https://a.com/1' }], updatedAt: '2026-11-01', ownedByCompany: true, canEdit: true, canDelete: true, lockReason: null,
}

describe('templateToForm', () => {
  it('leva cabeçalho, corpo com exemplos, rodapé e botões para o formulário de edição', () => {
    const form = templateToForm(base)
    expect(form).toMatchObject({ category: 'MARKETING', headerType: 'TEXT', headerText: 'Olá {{1}}', headerExample: 'Maria', body: 'Sua cotação {{1}} está pronta.', bodyExamples: ['CT-1'], footer: 'Rodapé' })
    expect(form.buttons[0]).toMatchObject({ type: 'URL', url: 'https://a.com/{{1}}', urlExample: 'https://a.com/1' })
  })

  it('autenticação: lê recomendação, validade e texto do botão; corpo, rodapé e o botão OTP não viram campos', () => {
    const form = templateToForm({
      ...base, category: 'AUTHENTICATION', header: null,
      body: { text: '*{{1}}* é seu código de verificação. Para sua segurança, não compartilhe este código.' }, footer: 'Este código expira em 10 minutos.',
      buttons: [{ type: 'OTP', text: 'Copiar' }],
    })
    expect(form).toMatchObject({ category: 'AUTHENTICATION', body: '', footer: '', buttons: [], authSecurityRecommendation: true, authCodeExpirationMinutes: 10, authButtonText: 'Copiar' })
  })

  it('prévia da autenticação monta o texto fixo da Meta', () => {
    expect(authenticationPreview({ authSecurityRecommendation: false, authCodeExpirationMinutes: null })).toEqual({ body: '*123456* é o seu código de verificação.', footer: '' })
    expect(authenticationPreview({ authSecurityRecommendation: true, authCodeExpirationMinutes: 5 }).footer).toBe('Este código expira em 5 minutos.')
  })
})
