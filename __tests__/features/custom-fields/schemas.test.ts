import { describe, expect, it } from 'vitest'
import { buildCustomFieldValuesSchema, customFieldInputSchema, customFieldIssues, customFieldKeyFromLabel } from '@/features/custom-fields/schemas'
import { customFieldFullRow, customFieldHighlight, customFieldOptions, formatCustomFieldValue } from '@/features/custom-fields/utils/format'
import type { CustomFieldDto } from '@/features/custom-fields/types'
import { DEFAULT_PRESENTATION, DEFAULT_USES } from '@/features/custom-fields/constants'
import { CONNECTORS } from '@/features/data-sources/constants'

const def = (chave: string, tipo: CustomFieldDto['tipo'], extra: Partial<CustomFieldDto> = {}) => ({ chave, rotulo: chave, tipo, opcoes: [] as string[], obrigatorio: false, ...extra })

const DEFS = [
  def('categoria', 'lista', { rotulo: 'Categoria', opcoes: ['Transportadora', 'Produtor rural'] }),
  def('veiculos', 'numero'),
  def('limite', 'moeda'),
  def('desde', 'data'),
  def('vip', 'sim_nao'),
  def('linhas', 'lista_multipla', { opcoes: ['Pneus', 'Recapagem', 'Serviços'] }),
  def('obs', 'texto'),
]

describe('valores dos campos personalizados', () => {
  it('converte cada tipo: lista sem acento/caixa, número e moeda pt-BR, data dd/mm/aaaa, sim/não e múltipla sem repetir', () => {
    const parsed = buildCustomFieldValuesSchema(DEFS).parse({
      categoria: 'produtor RURAL',
      veiculos: '1.234,5',
      limite: 'R$ 50.000,456',
      desde: '28/09/2026',
      vip: 'sim',
      linhas: ['pneus', 'Pneus', 'serviços'],
      obs: '  cliente antigo  ',
    })
    expect(parsed).toEqual({ categoria: 'Produtor rural', veiculos: 1234.5, limite: 50000.46, desde: '2026-09-28', vip: true, linhas: ['Pneus', 'Serviços'], obs: 'cliente antigo' })
  })

  it('número pt-BR: ponto de milhar sem vírgula é milhar; ponto decimal fora desse formato vale', () => {
    const schema = buildCustomFieldValuesSchema([def('n', 'numero')])
    expect(['1.250', '1.250.000', '1.5', '1234.5', '12,5'].map((n) => schema.parse({ n }).n)).toEqual([1250, 1250000, 1.5, 1234.5, 12.5])
  })

  it('vazio limpa (null); campo ausente fica de fora (a API manda só o que mudou)', () => {
    expect(buildCustomFieldValuesSchema(DEFS).parse({ obs: '', linhas: [], veiculos: null })).toEqual({ obs: null, linhas: null, veiculos: null })
  })

  it('recusa chave desconhecida, opção fora da lista e data inexistente, com mensagem por campo', () => {
    const result = buildCustomFieldValuesSchema(DEFS).safeParse({ segmento: 'x', categoria: 'Governo', desde: '2026-02-30' })
    expect(result.success).toBe(false)
    const issues = customFieldIssues(result.error!)
    expect(issues.segmento).toBe('Campo desconhecido: segmento')
    expect(issues.categoria).toMatch(/^Escolha uma das opções de Categoria: Transportadora, Produtor rural/)
    expect(issues.desde).toMatch(/data válida/)
  })

  it('com exigirObrigatorios (formulário), o obrigatório precisa de valor', () => {
    const defs = [def('potencial', 'lista', { rotulo: 'Potencial', opcoes: ['Alto', 'Baixo'], obrigatorio: true })]
    const result = buildCustomFieldValuesSchema(defs, { exigirObrigatorios: true }).safeParse({})
    expect(customFieldIssues(result.error!)).toEqual({ potencial: 'Preencha Potencial' })
    expect(buildCustomFieldValuesSchema(defs).safeParse({}).success).toBe(true)
  })
})

describe('número e moeda: mínimo, teto e casas decimais', () => {
  const LIMITE = def('limite', 'moeda', { rotulo: 'Limite de crédito' })
  const NOTAS = def('notas', 'numero', { rotulo: 'Notas em 12 meses', casasDecimais: 'inteiro' as const })
  const PESO = def('peso', 'numero', { rotulo: 'Peso', casasDecimais: 'decimal' as const })
  const schema = buildCustomFieldValuesSchema([LIMITE, NOTAS, PESO])
  const issues = (values: Record<string, unknown>) => {
    const result = schema.safeParse(values)
    return result.success ? {} : customFieldIssues(result.error)
  }

  it('nenhum número ou moeda aceita negativo (inclusive em notação científica)', () => {
    expect(issues({ limite: '-12.345.678.901.234.567,00', notas: '-3,5e9', peso: -1 })).toEqual({
      limite: 'Limite de crédito: informe um valor a partir de 0',
      notas: 'Notas em 12 meses: informe um valor a partir de 0',
      peso: 'Peso: informe um valor a partir de 0',
    })
  })

  it('teto: moeda até R$ 999.999.999,99 e número até 999.999.999', () => {
    expect(schema.parse({ limite: '999.999.999,99', notas: '999.999.999', peso: '999.999.999' })).toEqual({ limite: 999999999.99, notas: 999999999, peso: 999999999 })
    expect(issues({ limite: '1.000.000.000,00', notas: 1_000_000_000, peso: '999999999,01' })).toEqual({
      limite: 'Limite de crédito: o valor máximo é R$ 999.999.999,99',
      notas: 'Notas em 12 meses: o valor máximo é 999.999.999',
      peso: 'Peso: o valor máximo é 999.999.999',
    })
  })

  it('inteiro não aceita decimal; decimal e moeda arredondam a 2 casas', () => {
    expect(issues({ notas: '12,5' })).toEqual({ notas: 'Notas em 12 meses: informe um número inteiro' })
    expect(schema.parse({ notas: '3.500', peso: '12,345', limite: '12,345' })).toEqual({ notas: 3500, peso: 12.35, limite: 12.35 })
  })

  it('o valor gravado é exatamente o digitado e o vazio continua permitido', () => {
    expect(schema.parse({ limite: '1.234.567,89', notas: '', peso: null })).toEqual({ limite: 1234567.89, notas: null, peso: null })
    expect(schema.parse({ limite: '0,00', notas: '0' })).toEqual({ limite: 0, notas: 0 })
  })

  it('campo número antigo sem a opção é decimal', () => {
    expect(buildCustomFieldValuesSchema([def('n', 'numero')]).parse({ n: '1,5' })).toEqual({ n: 1.5 })
  })

})

describe('definição do campo', () => {
  it('casas decimais: campo Número novo nasce inteiro; os demais tipos não têm a opção', () => {
    expect(customFieldInputSchema.parse({ rotulo: 'Veículos', tipo: 'numero' }).casasDecimais).toBe('inteiro')
    expect(customFieldInputSchema.parse({ rotulo: 'Peso', tipo: 'numero', casasDecimais: 'decimal' }).casasDecimais).toBe('decimal')
    expect(customFieldInputSchema.parse({ rotulo: 'Limite', tipo: 'moeda', casasDecimais: 'inteiro' }).casasDecimais).toBeNull()
  })

  it('chave a partir do rótulo, sem acento e começando por letra', () => {
    expect(customFieldKeyFromLabel('Veículos na frota')).toBe('veiculos_na_frota')
    expect(customFieldKeyFromLabel('12 meses: total (R$)')).toBe('campo_12_meses_total_r')
  })

  it('lista exige opção (sem repetir); campo da fonte nunca é obrigatório; tipo sem lista descarta opções', () => {
    expect(customFieldInputSchema.safeParse({ rotulo: 'Categoria', tipo: 'lista' }).success).toBe(false)
    expect(customFieldInputSchema.safeParse({ rotulo: 'Categoria', tipo: 'lista', opcoes: ['Agro', 'agro'] }).success).toBe(false)
    expect(customFieldInputSchema.parse({ rotulo: 'Veículos', tipo: 'numero', preenchidoPor: 'fonte', obrigatorio: true, opcoes: ['x'] })).toMatchObject({ obrigatorio: false, opcoes: [], entidade: 'clientes' })
  })

})

describe('exibição', () => {
  it('formata cada tipo para a ficha', () => {
    expect(formatCustomFieldValue({ tipo: 'moeda' }, 1234.5)).toMatch(/^R\$ 1\.234,50$/)
    expect(formatCustomFieldValue({ tipo: 'data' }, '2026-09-28')).toBe('28/09/2026')
    expect(formatCustomFieldValue({ tipo: 'sim_nao' }, false)).toBe('Não')
    expect(formatCustomFieldValue({ tipo: 'lista_multipla' }, ['Pneus', 'Recapagem', 'Serviços'])).toBe('Pneus, Recapagem e Serviços')
    expect(formatCustomFieldValue({ tipo: 'texto' }, null)).toBeNull()
  })

  it('opções de lista uma a uma (badges do card do funil); vazio e outros tipos → null', () => {
    expect(customFieldOptions({ tipo: 'lista' }, 'Empresas com grandes equipes comerciais')).toEqual(['Empresas com grandes equipes comerciais'])
    expect(customFieldOptions({ tipo: 'lista_multipla' }, ['Pneus', '', 'Recapagem'])).toEqual(['Pneus', 'Recapagem'])
    expect(customFieldOptions({ tipo: 'lista_multipla' }, [])).toBeNull()
    expect(customFieldOptions({ tipo: 'lista' }, null)).toBeNull()
    expect(customFieldOptions({ tipo: 'texto' }, 'Pneus')).toBeNull()
  })

  it('linha inteira no card do funil: texto, lista e lista múltipla; tipos curtos na grade (ZC-56)', () => {
    expect((['texto', 'lista', 'lista_multipla'] as const).map(customFieldFullRow)).toEqual([true, true, true])
    expect((['numero', 'moeda', 'data', 'sim_nao'] as const).map(customFieldFullRow)).toEqual([false, false, false, false])
  })

})

describe('destaques da ficha', () => {
  const ap = (extra = {}) => ({ destaque: true, tom: 'neutro' as const, tempoDecorrido: false, ...extra })
  it('lista vira selo; sim/não usa o tom no sim e fica apagado no não; data com tempo decorrido; vazio some', () => {
    expect(customFieldHighlight({ tipo: 'lista', rotulo: 'Categoria', apresentacao: ap() }, 'TRANSPORTADORA')).toEqual({ texto: 'TRANSPORTADORA', estilo: 'selo', rotulo: 'Categoria', link: null })
    expect(customFieldHighlight({ tipo: 'sim_nao', rotulo: 'Títulos vencidos', apresentacao: ap({ tom: 'alerta' }) }, true)).toMatchObject({ texto: 'Títulos vencidos', estilo: 'alerta' })
    expect(customFieldHighlight({ tipo: 'sim_nao', rotulo: 'Títulos vencidos', apresentacao: ap({ tom: 'alerta' }) }, false)).toMatchObject({ texto: 'Títulos vencidos: não', estilo: 'apagado' })
    expect(customFieldHighlight({ tipo: 'data', rotulo: 'Cliente desde', apresentacao: ap({ tempoDecorrido: true }) }, '2023-11-07', new Date('2026-10-05T12:00:00Z'))!.texto).toBe('Cliente desde 07/11/2023 · há 2 anos')
    expect(customFieldHighlight({ tipo: 'moeda', rotulo: 'Total 12 meses', apresentacao: ap() }, 33632.26)!.texto).toBe('Total 12 meses: R$ 33.632,26')
    expect(customFieldHighlight({ tipo: 'numero', rotulo: 'Veículos', apresentacao: ap() }, null)).toBeNull()
  })

  it('texto com site traz o link e mantém o texto de hoje; frase e outros tipos sem link (ZC-68)', () => {
    expect(customFieldHighlight({ tipo: 'texto', rotulo: 'Website', apresentacao: ap() }, 'zaturno.com.br')).toEqual({
      texto: 'Website: zaturno.com.br',
      estilo: 'neutro',
      rotulo: 'Website',
      link: { href: 'https://zaturno.com.br', texto: 'zaturno.com.br' },
    })
    expect(customFieldHighlight({ tipo: 'texto', rotulo: 'Obs.', apresentacao: ap() }, 'Cliente desde 2010')!.link).toBeNull()
    expect(customFieldHighlight({ tipo: 'moeda', rotulo: 'Total', apresentacao: ap() }, 10)!.link).toBeNull()
    expect(customFieldHighlight({ tipo: 'lista', rotulo: 'Site', apresentacao: ap() }, 'zaturno.com.br')!.link).toBeNull()
  })
})
