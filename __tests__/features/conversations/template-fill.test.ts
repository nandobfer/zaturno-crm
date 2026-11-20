import { describe, expect, it } from 'vitest'
import { missingFields, renderVariables, templateContent, templateFields, templateShortcuts } from '@/features/conversations/utils/template-fill'
import type { SendableTemplateDto } from '@/features/conversations/types'

const template: SendableTemplateDto = {
  templateId: 't1', name: 'boas_vindas', language: 'pt_BR', category: 'MARKETING',
  header: { format: 'TEXT', text: 'Olá, {{1}}', example: 'Ana' },
  body: 'Oi {{1}}, sua proposta {{2}} está pronta. *Aproveite* {{1}}!', bodyExamples: ['Ana', '123'],
  footer: 'Zaturno', suportado: true, motivo: null,
  buttons: [
    { type: 'URL', text: 'Ver proposta', url: 'https://x.com/p/{{1}}', example: 'abc' },
    { type: 'COPY_CODE', text: 'Copiar código', example: 'CUPOM10' },
    { type: 'QUICK_REPLY', text: 'Não tenho interesse' },
  ],
}

describe('variáveis de template no atendimento', () => {
  it('campos: cabeçalho, corpo (sem repetir) e botões de URL dinâmica e copiar código', () => {
    expect(templateFields(template).map((field) => field.key)).toEqual(['header.1', 'body.1', 'body.2', 'button.0', 'button.1'])
    expect(templateFields(template).find((f) => f.key === 'body.2')?.example).toBe('123')
  })

  it('renderiza o texto final e os botões; falta de valor é apontada', () => {
    const values = { parametros: { '1': 'João', '2': 'P-9' }, parametrosCabecalho: { '1': 'João' }, parametrosBotoes: [{ index: 0, subType: 'url' as const, value: 'P-9' }, { index: 1, subType: 'copy_code' as const, value: 'X1' }] }
    const content = templateContent(template, values)
    expect(content).toMatchObject({ templateId: 't1', language: 'pt_BR', texto: 'Oi João, sua proposta P-9 está pronta. *Aproveite* João!', cabecalho: 'Olá, João', rodape: 'Zaturno', parametros: ['João', 'P-9'] })
    expect(content.botoesTemplate?.[0]).toEqual({ type: 'URL', text: 'Ver proposta', url: 'https://x.com/p/P-9' })
    expect(missingFields(template, values)).toEqual([])
    expect(missingFields(template, { parametros: { '1': ' ' } }).map((f) => f.key)).toEqual(['header.1', 'body.1', 'body.2', 'button.0', 'button.1'])
    expect(renderVariables('{{1}} e {{3}}', ['a'])).toBe('a e {{3}}')
  })

  it('atalhos do CRM: só os que têm valor; primeiro nome só quando difere', () => {
    expect(templateShortcuts({ contactName: 'Maria Souza', clientName: 'Agro Ltda', userName: 'Ana', companyName: null }).map((s) => s.value)).toEqual(['Maria Souza', 'Maria', 'Agro Ltda', 'Ana'])
    expect(templateShortcuts({ contactName: 'Maria' }).map((s) => s.label)).toEqual(['Nome do contato'])
  })
})
