import { describe, expect, it } from 'vitest'
import {
  conversationMappingIssues,
  renderConversationText,
  resolveConversationSource,
  toStartConversationInput,
  type ConversationRecipient,
  type ConversationTemplateDraft,
} from '@/features/conversations/utils/conversation-template-mapping'
import { commonParameters, recipientParameters, type CampaignTemplateValue } from '@/features/campaigns/utils/template-variables'
import type { WhatsAppTemplateDto } from '@/features/settings/types'

const template = {
  templateId: 't1',
  header: { format: 'TEXT', text: 'Oi {{1}}', examples: { '1': 'Ana' } },
  body: { text: 'Olá {{1}}, aqui é {{2}} da {{3}}. {{4}}', examples: {} },
  buttons: [{ type: 'URL', text: 'Abrir', url: 'https://x.com/{{1}}', example: 'abc' }, { type: 'COPY_CODE', example: 'CUPOM' }],
} as unknown as WhatsAppTemplateDto

const recipient: ConversationRecipient = {
  cliente: { razaoSocial: 'Transportes Exemplo Ltda', nomeFantasia: null, cidade: 'Curitiba', uf: 'PR' },
  contato: { nome: 'Maria Souza' },
  responsavel: { vendedor: 'Carla Lima', filial: 'Matriz' },
  atendente: { nome: 'Fernando Fernandes' },
  empresa: { nome: 'Acme' },
}

const draft = (variaveis: ConversationTemplateDraft['variaveis'], midiaCabecalho: ConversationTemplateDraft['midiaCabecalho'] = null): ConversationTemplateDraft => ({
  templateId: 't1', templateName: 'boas_vindas', language: 'pt_BR', variaveis, midiaCabecalho,
})

const complete = draft({
  'header.1': { tipo: 'contato', campo: 'primeiroNome' },
  'body.1': { tipo: 'contato', campo: 'nome' },
  'body.2': { tipo: 'atendente', campo: 'primeiroNome' },
  'body.3': { tipo: 'empresa', campo: 'nome' },
  'body.4': { tipo: 'texto', valor: 'Até logo' },
  'button.0': { tipo: 'cliente', campo: 'cidade' },
  'button.1': { tipo: 'responsavel', campo: 'vendedor' },
})

describe('mapa de template da Nova conversa', () => {
  it('cada origem vira o valor real deste contato (contato, atendente, empresa, cliente, responsável, texto)', () => {
    expect(resolveConversationSource({ tipo: 'atendente', campo: 'nome' }, recipient)).toBe('Fernando Fernandes')
    expect(resolveConversationSource({ tipo: 'responsavel', campo: 'filial' }, recipient)).toBe('Matriz')
    expect(toStartConversationInput(template, complete, recipient)).toEqual({
      templateId: 't1',
      templateName: 'boas_vindas',
      language: 'pt_BR',
      parametros: { '1': 'Maria Souza', '2': 'Fernando', '3': 'Acme', '4': 'Até logo' },
      parametrosCabecalho: { '1': 'Maria' },
      parametrosBotoes: [{ index: 0, subType: 'url', value: 'Curitiba' }, { index: 1, subType: 'copy_code', value: 'Carla Lima' }],
    })
    expect(renderConversationText(template.body.text, 'body', complete, recipient)).toBe('Olá Maria Souza, aqui é Fernando da Acme. Até logo')
  })

  it('pendências: sem origem, texto vazio, dado vazio no cadastro e arquivo do cabeçalho', () => {
    expect(conversationMappingIssues(template, complete, recipient)).toEqual([])
    const issues = conversationMappingIssues(template, draft({ 'body.1': { tipo: 'cliente', campo: 'nomeFantasia' }, 'body.4': { tipo: 'texto', valor: ' ' } }), recipient)
    expect(issues).toContain('Mensagem {{1}}: o dado está vazio no cadastro')
    expect(issues).toContain('Mensagem {{4}}: complete a origem')
    expect(issues).toContain('Mensagem {{2}}: escolha a origem')
    const media = { ...template, header: { format: 'IMAGE' } } as unknown as WhatsAppTemplateDto
    expect(conversationMappingIssues(media, complete, recipient)).toContain('Envie o arquivo do cabeçalho')
    expect(conversationMappingIssues(media, { ...complete, midiaCabecalho: { storageKey: 'k', fileName: 'f.png', mimeType: 'image/png', fileSize: 1 } }, recipient)).not.toContain('Envie o arquivo do cabeçalho')
  })

  it('a campanha segue igual com o mapa extraído (regressão: comuns × por destinatário)', () => {
    const value: CampaignTemplateValue = {
      templateId: 't1', nome: 'x', idioma: 'pt_BR', categoria: 'MARKETING',
      variaveis: { 'body.1': { tipo: 'contato', campo: 'nome', seVazio: 'cliente' }, 'body.2': { tipo: 'campanha', campo: 'nome' } },
    }
    const fixed = { campanha: { nome: 'Black Friday' }, oferta: null, empresa: { nome: 'Acme' } }
    expect(commonParameters(template, value, fixed).parameters).toEqual({ '2': 'Black Friday' })
    expect(recipientParameters(template, value, { cliente: recipient.cliente, contato: { nome: '' }, responsavel: recipient.responsavel }).parameters).toEqual({ '1': 'cliente' })
  })
})
