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
