import { describe, expect, it } from 'vitest'
import { checkCampaignAction, isDispatchAction } from '@/features/campaigns/utils/lifecycle'
import { renderCommon, renderWithSources, type CampaignTemplateValue } from '@/features/campaigns/utils/template-variables'

/** Regras puras do ciclo de vida do disparo e do texto gravado. */

describe('ciclo de vida com o disparo', () => {
  const ctx = (status: Parameters<typeof checkCampaignAction>[1]['status']) => ({ status, userId: 'u', submetidaPor: 'x' })
  it('concluir e abortar valem de agendada, em disparo e pausada; pausar de agendada e em disparo', () => {
    for (const status of ['agendada', 'em_disparo', 'pausada'] as const) {
      expect(checkCampaignAction('complete', ctx(status))).toMatchObject({ ok: true, to: 'concluida' })
      expect(checkCampaignAction('abort', ctx(status))).toMatchObject({ ok: true, to: 'abortada' })
    }
    expect(checkCampaignAction('pause', ctx('agendada'))).toMatchObject({ ok: true })
    expect(checkCampaignAction('pause', ctx('pausada'))).toMatchObject({ ok: false, code: 'INVALID_STATUS' })
    expect(checkCampaignAction('abort', ctx('concluida'))).toMatchObject({ ok: false, code: 'INVALID_STATUS' })
    expect(isDispatchAction('complete')).toBe(true)
    expect(isDispatchAction('approve')).toBe(false)
  })
})

describe('texto gravado do disparo', () => {
  const value: CampaignTemplateValue = {
    templateId: 't', nome: 'oferta', idioma: 'pt_BR', categoria: 'MARKETING',
    variaveis: { 'body.1': { tipo: 'contato', campo: 'primeiroNome', seVazio: 'cliente' }, 'body.2': { tipo: 'campanha', campo: 'nome' } },
  }
  const fixed = { campanha: { nome: 'Safra' }, oferta: null, empresa: { nome: 'Acme' } }

  it('aplica só as variáveis comuns e completa por destinatário no envio', () => {
    const stored = renderCommon('Olá {{1}}, veja a {{2}}', 'body', value, fixed)
    expect(stored).toBe('Olá {{1}}, veja a Safra')
    const recipient = { cliente: { razaoSocial: 'X', nomeFantasia: null, cidade: '', uf: '' }, contato: { nome: 'Ana Souza' }, responsavel: { vendedor: null, filial: null } }
    expect(renderWithSources(stored, 'body', value, null, recipient)).toBe('Olá Ana, veja a Safra')
    expect(renderWithSources(stored, 'body', value, null, null)).toBe('Olá [Primeiro nome do contato], veja a Safra')
  })
})
