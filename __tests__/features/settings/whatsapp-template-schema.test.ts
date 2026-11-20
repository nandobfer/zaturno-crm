import { describe, expect, it } from 'vitest'
import { EMPTY_TEMPLATE_FORM, normalizeTemplateName, templateFormSchema, mediaUploadUrlSchema, type TemplateFormData } from '@/features/settings/schemas/whatsapp-template.schema'
import { compactVariables, examplesArray, fillVariables, maxVariable } from '@/features/settings/utils/template-variables'
import { insertText, toggleLinePrefix, toggleWrap } from '@/features/settings/utils/text-formatting'

const form = (over: Partial<TemplateFormData> = {}): TemplateFormData => ({ ...EMPTY_TEMPLATE_FORM, name: 'boas_vindas', body: 'Olá {{1}}, tudo bem?', bodyExamples: ['Ana'], ...over })
const errorsOf = (value: unknown) => {
  const result = templateFormSchema.safeParse(value)
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path.join('.'), issue.message]))
}
const button = (over: Record<string, unknown>) => ({ type: 'QUICK_REPLY', text: '', url: '', urlExample: '', phoneNumber: '', example: '', ...over })

describe('schema do template (mesmo no formulário e na API)', () => {
  it('template válido passa', () => {
    expect(templateFormSchema.safeParse(form()).success).toBe(true)
  })

  it('nome no formato da Meta e normalização do que é digitado', () => {
    expect(errorsOf(form({ name: 'Boas Vindas' })).name).toMatch(/minúsculas/)
    expect(normalizeTemplateName('Promoção de Verão - 2026!')).toBe('promocao_de_verao_2026')
  })

  it('corpo: variáveis numeradas em sequência, com exemplo, sem abrir nem fechar o texto', () => {
    expect(errorsOf(form({ body: '{{1}} chegou' })).body).toMatch(/começar/)
    expect(errorsOf(form({ body: 'Olá {{1}}' })).body).toMatch(/terminar/)
    expect(errorsOf(form({ body: 'Olá {{2}} tudo' })).body).toMatch(/sequência/)
    expect(errorsOf(form({ body: 'Olá {{nome}} tudo' })).body).toMatch(/numeradas/)
    expect(errorsOf(form({ bodyExamples: [] }))['bodyExamples.0']).toBe('Informe o exemplo de {{1}}')
    expect(errorsOf(form({ body: 'x'.repeat(1025) })).body).toMatch(/1024/)
  })

  it('cabeçalho de texto com uma variável e exemplo; mídia exige o arquivo enviado', () => {
    expect(errorsOf(form({ headerType: 'TEXT', headerText: 'Oi {{1}} {{2}}' })).headerText).toMatch(/uma variável/)
    expect(errorsOf(form({ headerType: 'TEXT', headerText: 'Oi {{1}}' })).headerExample).toBeTruthy()
    expect(errorsOf(form({ headerType: 'IMAGE', headerMedia: null })).headerMedia).toMatch(/arquivo/)
    expect(errorsOf(form({ footer: 'Rodapé {{1}}' })).footer).toMatch(/variáveis/)
  })

  it('botões: limites por tipo, respostas rápidas juntas, URL com variável no fim e telefone internacional', () => {
    const urls = [1, 2, 3].map(() => button({ type: 'URL', text: 'Site', url: 'https://a.com' }))
    expect(errorsOf(form({ buttons: urls as TemplateFormData['buttons'] })).buttons).toMatch(/2 botões de site/)
    const mixed = [button({ text: 'A' }), button({ type: 'URL', text: 'Site', url: 'https://a.com' }), button({ text: 'B' })]
    expect(errorsOf(form({ buttons: mixed as TemplateFormData['buttons'] })).buttons).toMatch(/juntas/)
    const errors = errorsOf(form({ buttons: [button({ type: 'URL', text: 'Pedido', url: 'https://a.com/{{1}}/x' }), button({ type: 'PHONE_NUMBER', text: 'Ligar', phoneNumber: '41 9999' })] as TemplateFormData['buttons'] }))
    expect(errors['buttons.0.url']).toMatch(/final/)
    expect(errors['buttons.1.phoneNumber']).toMatch(/internacional/)
    expect(errorsOf(form({ buttons: [button({ type: 'URL', text: 'Pedido', url: 'https://a.com/p/{{1}}' })] as TemplateFormData['buttons'] }))['buttons.0.urlExample']).toBeTruthy()
  })

  it('arquivo do cabeçalho: tipo e tamanho da Meta', () => {
    expect(mediaUploadUrlSchema.safeParse({ format: 'IMAGE', fileName: 'a.gif', mimeType: 'image/gif', size: 10 }).success).toBe(false)
    expect(mediaUploadUrlSchema.safeParse({ format: 'VIDEO', fileName: 'a.mp4', mimeType: 'video/mp4', size: 17 * 1024 * 1024 }).success).toBe(false)
    expect(mediaUploadUrlSchema.safeParse({ format: 'DOCUMENT', fileName: 'a.pdf', mimeType: 'application/pdf', size: 1024 }).success).toBe(true)
  })
})

describe('variáveis numeradas', () => {
  it('compacta a numeração depois de apagar uma variável, levando os exemplos', () => {
    expect(compactVariables('Oi {{1}}, pedido {{3}} de {{3}}', ['Ana', 'x', 'P-1'])).toEqual({ text: 'Oi {{1}}, pedido {{2}} de {{2}}', examples: ['Ana', 'P-1'] })
    expect(maxVariable('a {{2}} b {{10}}')).toBe(10)
    expect(fillVariables('Oi {{1}} e {{2}}', ['Ana'])).toBe('Oi Ana e {{2}}')
    expect(examplesArray({ '2': 'B', '1': 'A' })).toEqual(['A', 'B'])
  })
})

describe('barra de formatação', () => {
  it('marca a seleção, deixando espaços fora, e desmarca ao repetir', () => {
    const bold = toggleWrap('Olá mundo ', 4, 10, '*')
    expect(bold).toEqual({ value: 'Olá *mundo* ', selectionStart: 4, selectionEnd: 11 })
    expect(toggleWrap(bold.value, 5, 10, '*').value).toBe('Olá mundo ')
  })

  it('sem seleção insere o par com o cursor no meio; várias linhas marcam linha a linha', () => {
    expect(toggleWrap('ab', 1, 1, '_')).toEqual({ value: 'a__b', selectionStart: 2, selectionEnd: 2 })
    expect(toggleWrap('um\ndois', 0, 7, '~').value).toBe('~um~\n~dois~')
    expect(toggleWrap('um\ndois', 0, 7, '```').value).toBe('```um\ndois```')
  })

  it('listas e citação nas linhas selecionadas (liga e desliga)', () => {
    const numbered = toggleLinePrefix('a\nb\nc', 0, 5, 'numbered')
    expect(numbered.value).toBe('1. a\n2. b\n3. c')
    expect(toggleLinePrefix(numbered.value, 0, numbered.value.length, 'numbered').value).toBe('a\nb\nc')
    expect(toggleLinePrefix('texto', 2, 2, 'quote').value).toBe('> texto')
    expect(insertText('Olá !', 4, 4, '{{1}}')).toEqual({ value: 'Olá {{1}}!', selectionStart: 9, selectionEnd: 9 })
  })
})
