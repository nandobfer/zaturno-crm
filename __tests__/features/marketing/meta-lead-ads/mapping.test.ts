import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metaFormConfigSchema, leadgenValueSchema } from '@/features/marketing/meta-lead-ads/schemas'
import { submissionKey } from '@/features/marketing/meta-lead-ads/utils/identity'
import { parseLosslessJson } from '@/features/marketing/meta-lead-ads/utils/lossless-json'
import { mapAnswers, structureChanges } from '@/features/marketing/meta-lead-ads/utils/mapping'
import { suggestTargets } from '@/features/marketing/meta-lead-ads/utils/suggest-targets'

beforeEach(() => vi.stubEnv('INTEGRATIONS_ENCRYPTION_KEY', 'chave-de-teste'))
afterEach(() => vi.unstubAllEnvs())

const form = {
  perguntas: [
    { chave: 'full_name', rotulo: 'Nome', tipo: 'FULL_NAME', opcoes: [] },
    { chave: 'phone', rotulo: 'Celular', tipo: 'PHONE', opcoes: [] },
    { chave: 'uf', rotulo: 'Estado', tipo: 'CUSTOM', opcoes: [{ chave: 'k1', valor: 'Paraná' }] },
  ],
  avisos: [{ chave: 'c1', texto: 'Aceito', premarcada: false }],
}
const campos = [{ pergunta: 'full_name', tipo: 'FULL_NAME', destino: 'nome' }, { pergunta: 'phone', tipo: 'PHONE', destino: 'celular' }, { pergunta: 'uf', tipo: 'CUSTOM', destino: 'uf' }]
const config = { campos, autorizacoes: [{ aviso: 'c1', texto: 'Aceito', finalidade: 'atribuicao' as const, textoVersao: 1 }] }

describe('ids da Meta', () => {
  it('inteiro longo chega com todos os dígitos; texto e número pequeno não mudam', () => {
    expect(parseLosslessJson('{"a":900719925474099312345,"b":12,"c":"x \\"900719925474099312345\\" y","d":-1.5}')).toEqual({ a: '900719925474099312345', b: 12, c: 'x "900719925474099312345" y', d: -1.5 })
    expect(() => parseLosslessJson('{')).toThrow(SyntaxError)
  })

  it('o mesmo envio tem a mesma chave como texto ou número, e outra em cada empresa ou formulário', () => {
    const value = (id: string) => leadgenValueSchema.parse(parseLosslessJson(`{"leadgen_id":${id},"page_id":1,"form_id":2,"created_time":1767225600}`)).leadgen_id
    expect(value('90071992547409931')).toBe(value('"90071992547409931"'))
    const base = { companyId: 'a', pageId: '1', formId: '2', leadgenId: '3' }
    const keys = [base, { ...base, companyId: 'b' }, { ...base, formId: '9' }, { ...base, pageId: '9' }].map(submissionKey)
    expect(new Set(keys).size).toBe(4)
    expect(submissionKey({ ...base })).toBe(keys[0])
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('mapeamento', () => {
  it('normaliza as respostas, troca a chave da opção pelo texto e recusa telefone fixo no celular', () => {
    const answers = [{ pergunta: 'full_name', valores: [' Ana Souza '] }, { pergunta: 'phone', valores: ['(41) 99999-0000'] }, { pergunta: 'uf', valores: ['k1'] }]
    expect(mapAnswers(form, config, answers, []).pessoa).toMatchObject({ nome: 'Ana Souza', celular: '5541999990000', uf: 'PR' })
    const wrong = mapAnswers(form, config, [{ pergunta: 'phone', valores: ['4133330000'] }], [])
    expect(wrong.pessoa.celular).toBeNull()
    expect(wrong.itens.map((item) => item.situacao)).toEqual(['vazio', 'invalido', 'vazio'])
  })

  it('pergunta de outro tipo, texto novo da caixa ou caixa premarcada pedem revisão; rótulo novo não', () => {
    expect(structureChanges(form, config)).toEqual([])
    expect(structureChanges({ ...form, perguntas: form.perguntas.map((item) => ({ ...item, rotulo: 'Outro' })) }, config)).toEqual([])
    expect(structureChanges({ ...form, perguntas: form.perguntas.map((item) => (item.chave === 'phone' ? { ...item, tipo: 'EMAIL' } : item)) }, config)).toEqual(['Celular'])
    expect(structureChanges({ ...form, avisos: [{ ...form.avisos[0], texto: 'Outro texto' }] }, config)).toEqual(['Aceito'])
    expect(structureChanges({ ...form, avisos: [{ ...form.avisos[0], premarcada: true }] }, config)).toEqual(['Aceito'])
  })

  it('sugere só os tipos padronizados e nunca adivinha pergunta personalizada', () => {
    expect(suggestTargets(form.perguntas)).toEqual([{ pergunta: 'full_name', destino: 'nome' }, { pergunta: 'phone', destino: 'celular' }])
  })
})

describe('configuração', () => {
  const input = { campos: campos.map(({ pergunta, destino }) => ({ pergunta, destino })), autorizacoes: [], coluna: 'novo', filialId: null, distribuicao: 'sem_responsavel', alternativa: null, vendedorId: null, rodizio: [] }
  const issues = (extra: object) => metaFormConfigSchema.safeParse({ ...input, ...extra }).error?.issues.map((item) => item.path[0]) ?? []

  it('exige identificação, destinos únicos e quem recebe', () => {
    expect(issues({})).toEqual([])
    expect(issues({ campos: [{ pergunta: 'full_name', destino: 'nome' }] })).toEqual(['campos'])
    expect(issues({ campos: [...input.campos, { pergunta: 'x', destino: 'nome' }] })).toEqual(['campos'])
    expect(issues({ distribuicao: 'fixo' })).toEqual(['vendedorId'])
    expect(issues({ distribuicao: 'rodizio' })).toEqual(['rodizio'])
    expect(issues({ distribuicao: 'carteira' })).toEqual(['alternativa'])
  })
})
