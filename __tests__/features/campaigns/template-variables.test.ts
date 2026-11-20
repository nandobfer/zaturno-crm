import { describe, expect, it } from 'vitest'
import {
  campaignTemplateFields,
  commonParameters,
  recipientParameters,
  renderWithSources,
  templateMappingIssues,
  type CampaignTemplateValue,
  type FixedData,
  type RecipientData,
} from '@/features/campaigns/utils/template-variables'
import { campaignTemplateSchema } from '@/features/campaigns/schemas'
import { templatePending } from '@/features/campaigns/hooks/useCampaignWizard'
import type { WhatsAppTemplateDto } from '@/features/settings/types'

const template = (over: Partial<WhatsAppTemplateDto> = {}) =>
  ({
    header: { format: 'TEXT', text: 'Oferta {{1}}', examples: { '1': 'Safra' } },
    body: { text: 'Olá {{1}}, {{2}} tem condição especial até {{3}}.', examples: { '1': 'João' } },
    buttons: [
      { type: 'URL', text: 'Ver oferta', url: 'https://acme.com/o/{{1}}', example: 'abc' },
      { type: 'COPY_CODE', example: 'CUPOM10' },
      { type: 'QUICK_REPLY', text: 'Quero' },
    ],
    ...over,
  }) as WhatsAppTemplateDto

const fixed: FixedData = { campanha: { nome: 'Safra 2026' }, oferta: { nome: 'Pneus', fimVigencia: '31/10/2026' }, empresa: { nome: 'Acme' } }
const recipient = (over: Partial<RecipientData['cliente']> = {}, contato = 'Maria Souza'): RecipientData => ({
  cliente: { razaoSocial: 'Fazenda Sol', nomeFantasia: null, cidade: 'Rio Verde', uf: 'GO', ...over },
  contato: { nome: contato },
  responsavel: { vendedor: 'Carlos', filial: null },
})

const value: CampaignTemplateValue = {
  templateId: 't1', nome: 'oferta', idioma: 'pt_BR', categoria: 'MARKETING', midiaCabecalho: null,
  variaveis: {
    'header.1': { tipo: 'campanha', campo: 'nome' },
    'body.1': { tipo: 'contato', campo: 'primeiroNome', seVazio: 'cliente' },
    'body.2': { tipo: 'cliente', campo: 'nomeFantasia', seVazio: 'sua fazenda' },
    'body.3': { tipo: 'oferta', campo: 'fimVigencia' },
    'button.0': { tipo: 'texto', valor: 'safra26' },
    'button.1': { tipo: 'responsavel', campo: 'filial', seVazio: 'ZATURNO' },
  },
}

describe('variáveis do template da campanha', () => {
  it('lista cabeçalho, corpo e botões dinâmicos na ordem (resposta rápida não tem variável)', () => {
    expect(campaignTemplateFields(template()).map((field) => field.key)).toEqual(['header.1', 'body.1', 'body.2', 'body.3', 'button.0', 'button.1'])
  })

  it('separa as comuns (campanha, oferta, empresa, texto) das por destinatário, com "se vazio"', () => {
    expect(commonParameters(template(), value, fixed)).toEqual({
      parameters: { '3': '31/10/2026' },
      headerParameters: { '1': 'Safra 2026' },
      buttonParameters: [{ index: 0, subType: 'url', value: 'safra26' }],
    })
    expect(recipientParameters(template(), value, recipient())).toEqual({
      parameters: { '1': 'Maria', '2': 'sua fazenda' },
      headerParameters: {},
      buttonParameters: [{ index: 1, subType: 'copy_code', value: 'ZATURNO' }],
    })
    expect(recipientParameters(template(), value, recipient({ nomeFantasia: 'Sol Agro' }, '  ')).parameters).toEqual({ '1': 'cliente', '2': 'Sol Agro' })
  })

  it('prévia: sem cliente mostra a origem entre colchetes; com cliente, o valor real', () => {
    expect(renderWithSources(template().body.text, 'body', value, fixed, null)).toBe('Olá [Primeiro nome do contato], [Nome fantasia] tem condição especial até 31/10/2026.')
    expect(renderWithSources(template().body.text, 'body', value, fixed, recipient())).toBe('Olá Maria, sua fazenda tem condição especial até 31/10/2026.')
  })

  it('pendências: origem faltando, texto vazio, "se vazio" faltando e arquivo do cabeçalho de mídia', () => {
    expect(templateMappingIssues(template(), value)).toEqual([])
    const incomplete: CampaignTemplateValue = {
      ...value,
      variaveis: { 'body.1': { tipo: 'contato', campo: 'nome' }, 'body.2': { tipo: 'texto', valor: ' ' }, 'body.3': { tipo: 'oferta', campo: 'inexistente' } },
    }
    expect(templateMappingIssues(template({ buttons: [] }), incomplete)).toEqual([
      'Cabeçalho {{1}}: escolha a origem',
      'Mensagem {{1}}: informe o valor para quando o dado estiver vazio',
      'Mensagem {{2}}: complete a origem',
      'Mensagem {{3}}: complete a origem',
    ])
    expect(templateMappingIssues(template({ header: { format: 'IMAGE' }, body: { text: 'Sem variáveis' }, buttons: [] }), { ...value, variaveis: {} })).toEqual(['Envie o arquivo do cabeçalho'])
  })

  it('schema aceita mapeamento incompleto no rascunho e recusa chave fora do padrão', () => {
    expect(campaignTemplateSchema.safeParse({ templateId: 't', nome: 'x', idioma: 'pt_BR', categoria: 'UTILITY' }).success).toBe(true)
    expect(campaignTemplateSchema.safeParse({ ...value, variaveis: { 'rodape.1': { tipo: 'texto', valor: 'x' } } }).success).toBe(false)
  })

  it('pendência da etapa: sem template, template indisponível e variáveis incompletas', () => {
    const dto = { templateId: 't1', ...template() } as WhatsAppTemplateDto
    expect(templatePending(null, [dto])).toEqual(['Template'])
    expect(templatePending({ ...value, templateId: 'outro' }, [dto])).toEqual(['Template indisponível'])
    expect(templatePending({ ...value, variaveis: {} }, [dto])).toEqual(['Variáveis do template'])
    expect(templatePending(value, [dto])).toEqual([])
  })
})
