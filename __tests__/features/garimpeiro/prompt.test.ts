import { describe, expect, it } from 'vitest'
import { DEFAULT_GARIMPEIRO_FEATURE } from '@/features/ai/schemas'
import { buildGarimpeiroInstructions, type GarimpeiroPromptInput } from '@/features/garimpeiro/engine/prompt'
import { garimpeiroFillableFields, toCustomFieldInput } from '@/features/garimpeiro/utils/fillable-fields'
import type { CustomFieldDto } from '@/features/custom-fields/types'

const base: GarimpeiroPromptInput = {
  empresa: 'Zaturno',
  instrucoes: 'Instruções',
  criterios: [{ id: 'c1', nome: 'Canal', descricao: 'agências e parceiros de revenda', peso: 90 }],
  pontuacaoMinima: 50,
  dadosObrigatorios: DEFAULT_GARIMPEIRO_FEATURE.dadosObrigatorios,
  dadosOpcionais: DEFAULT_GARIMPEIRO_FEATURE.dadosOpcionais,
  motivos: [],
  memorias: '',
  jev: false,
}

const field = (over: Partial<CustomFieldDto> = {}): CustomFieldDto => ({
  id: 'f1',
  entidade: 'clientes',
  chave: 'categoria',
  rotulo: 'Categoria',
  descricao: '',
  tipo: 'lista_multipla',
  opcoes: ['Agências e potenciais revendedores', 'Pequenas e médias empresas'],
  casasDecimais: null,
  preenchidoPor: 'usuarios',
  colunaFonte: null,
  permissao: null,
  apresentacao: { destaque: false, tom: 'neutro', tempoDecorrido: false },
  obrigatorio: false,
  interno: false,
  grupo: '',
  ordem: 0,
  usos: { lista: true, filtro: true, funil: true },
  arquivado: false,
  ...over,
})

describe('prompt do Agente Garimpeiro com os campos da ficha (ZC-54)', () => {
  it('lista o campo com chave, tipo, opções e se é obrigatório, e proíbe inventar', () => {
    const text = buildGarimpeiroInstructions({ ...base, camposFicha: [field(), field({ chave: 'frota', rotulo: 'Frota', tipo: 'numero', opcoes: [], obrigatorio: true, descricao: 'Veículos próprios' })] })
    expect(text).toContain('- Categoria (campo `categoria`, lista múltipla, uma ou mais opções: Agências e potenciais revendedores | Pequenas e médias empresas) — opcional.')
    expect(text).toContain('- Frota (campo `frota`, número) — obrigatório. Dica: Veículos próprios')
    expect(text).toContain('nunca invente')
    expect(text).toContain('Campo da ficha nunca vai em `dadosLivres`')
  })

  it('dado livre da aba global que é campo da ficha aponta para `campos`, não para dados livres', () => {
    const text = buildGarimpeiroInstructions({ ...base, dadosObrigatorios: [...base.dadosObrigatorios, { id: 'dado-cat', rotulo: 'Categoria', campo: null }], camposFicha: [field()] })
    expect(text).toContain('- Categoria (campo da ficha `categoria`: envie em `campos`)')
    expect(text).not.toContain('dado livre, id `dado-cat`')
  })

  it('sem campos da ficha, a seção não aparece', () => {
    const text = buildGarimpeiroInstructions(base)
    expect(text).not.toContain('Campos da ficha do cliente')
    expect(buildGarimpeiroInstructions({ ...base, camposFicha: [] })).toBe(text)
  })
})

describe('motivos de desqualificação como filtro de triagem (ZC-66)', () => {
  const motivos = [
    { id: 'r1', texto: 'Agência parceira de CRM concorrente (ex.: Kommo)', exemplos: [{ nome: 'Mind7Marketing', sinal: 'parceira oficial Kommo' }, { nome: 'V4 Company', sinal: null }] },
    { id: 'r2', texto: 'Empresa é um CRM', exemplos: [] },
  ]

  it('cada motivo aparece com o id e as empresas já barradas (quando houver)', () => {
    const text = buildGarimpeiroInstructions({ ...base, motivos })
    expect(text).toContain('- [r1] Agência parceira de CRM concorrente (ex.: Kommo)\n  Já barradas por este motivo: Mind7Marketing (parceira oficial Kommo); V4 Company')
    expect(text).toContain('- [r2] Empresa é um CRM\n')
  })

  it('o roteiro exige a conferência motivo a motivo antes da pontuação, e a regra de vínculo é genérica', () => {
    const text = buildGarimpeiroInstructions({ ...base, motivos })
    const conferencia = text.indexOf('3. ANTES de pontuar, confira a candidata contra CADA motivo')
    expect(conferencia).toBeGreaterThan(-1)
    expect(conferencia).toBeLessThan(text.indexOf('5. Pontue a candidata'))
    expect(text).toContain('`conferir_motivos`')
    expect(text).toContain('Parceria, revenda, representação, certificação ou exclusividade com a empresa, o produto ou a categoria que o motivo cita conta como encaixe')
    expect(text).toContain('mesmo que atenda aos critérios e pontue alto')
    // A regra do roteiro não cita concorrentes: Kommo só aparece pelo texto do motivo da empresa.
    expect(buildGarimpeiroInstructions({ ...base, motivos: [{ id: 'r9', texto: 'Redes de franquias', exemplos: [] }] })).not.toMatch(/Kommo|RD Station/)
  })

  it('sem motivos, a seção diz "nenhum" e a conferência é dispensada', () => {
    const text = buildGarimpeiroInstructions(base)
    expect(text).toContain('- (nenhum motivo cadastrado ainda)')
    expect(text).toContain('a conferência dos motivos não é necessária')
    expect(text).not.toContain('`conferir_motivos`')
  })
})

describe('campos que o agente preenche', () => {
  it('só os ativos das pessoas e sem permissão própria', () => {
    const defs = [field(), field({ chave: 'credito', permissao: 'clients.credit.view' as never }), field({ chave: 'erp', preenchidoPor: 'fonte' }), field({ chave: 'velho', arquivado: true })]
    expect(garimpeiroFillableFields(defs).map((def) => def.chave)).toEqual(['categoria'])
  })

  it('lista múltipla leva todos os valores; os demais tipos, um só', () => {
    const lista = field({ chave: 'porte', tipo: 'lista', rotulo: 'Porte' })
    expect(toCustomFieldInput([field(), lista], [{ chave: 'categoria', valores: ['A', 'B'] }, { chave: 'porte', valores: ['P'] }])).toEqual({ ok: true, campos: { categoria: ['A', 'B'], porte: 'P' } })
    expect(toCustomFieldInput([lista], [{ chave: 'porte', valores: ['P', 'G'] }])).toEqual({ ok: false, erro: 'Porte aceita um só valor' })
  })
})
