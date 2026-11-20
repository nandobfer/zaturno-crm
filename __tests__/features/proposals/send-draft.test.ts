import { describe, expect, it } from 'vitest'
import type { SendableTemplateDto } from '@/features/conversations/types'
import type { ProposalRecipientDto } from '@/features/proposals/types'
import { documentTemplates, EMPTY_SEND_DRAFT, sendDraftProblem, toSendInput } from '@/features/proposals/utils/send-draft'

const open: ProposalRecipientDto = { contactId: 'c1', nome: 'Marcos', celular: '5544998123344', principal: true, bloqueio: null, janelaExpiraEm: new Date(Date.now() + 3_600_000).toISOString() }
const closed: ProposalRecipientDto = { ...open, contactId: 'c2', janelaExpiraEm: null }
const template = (format: 'DOCUMENT' | 'IMAGE', body = 'Olá {{1}}, segue a proposta {{2}}.'): SendableTemplateDto => ({
  templateId: `t-${format}`,
  name: 'proposta_comercial',
  language: 'pt_BR',
  category: 'UTILITY',
  header: { format, exampleUrl: null },
  body,
  bodyExamples: ['Maria', '000123'],
  footer: null,
  buttons: [],
  suportado: true,
  motivo: null,
})

describe('envio da proposta: janela de 24 h e template', () => {
  it('janela aberta: vai como documento com a legenda', () => {
    expect(sendDraftProblem({ ...EMPTY_SEND_DRAFT, contactId: 'c1' }, open, undefined)).toBeNull()
    expect(toSendInput({ ...EMPTY_SEND_DRAFT, contactId: 'c1', legenda: ' Segue a proposta ' }, open, undefined)).toEqual({ contactId: 'c1', legenda: 'Segue a proposta' })
  })

  it('janela fechada: exige template com cabeçalho de documento e todas as variáveis', () => {
    const doc = template('DOCUMENT')
    expect(sendDraftProblem({ ...EMPTY_SEND_DRAFT, contactId: 'c2' }, closed, undefined)).toMatch(/janela de 24 h fechada/i)
    expect(sendDraftProblem({ ...EMPTY_SEND_DRAFT, contactId: 'c2', templateId: doc.templateId, values: { parametros: { '1': 'Marcos' } } }, closed, doc)).toMatch(/Preencha/)
    const draft = { ...EMPTY_SEND_DRAFT, contactId: 'c2', templateId: doc.templateId, values: { parametros: { '1': 'Marcos', '2': '000124' } } }
    expect(sendDraftProblem(draft, closed, doc)).toBeNull()
    expect(toSendInput(draft, closed, doc)).toEqual({ contactId: 'c2', template: { templateId: doc.templateId, templateName: 'proposta_comercial', language: 'pt_BR', parametros: { '1': 'Marcos', '2': '000124' } } })
  })

  it('só templates suportados com cabeçalho de documento levam o PDF', () => {
    expect(documentTemplates([template('DOCUMENT'), template('IMAGE'), { ...template('DOCUMENT'), suportado: false }]).map((item) => item.header?.format)).toEqual(['DOCUMENT'])
  })

  it('contato sem WhatsApp ou em opt-out bloqueia o envio', () => {
    expect(sendDraftProblem({ ...EMPTY_SEND_DRAFT, contactId: 'c1' }, { ...open, bloqueio: 'Em opt-out' }, undefined)).toMatch(/opt-out/)
    expect(sendDraftProblem(EMPTY_SEND_DRAFT, undefined, undefined)).toMatch(/Escolha o contato/)
  })
})
