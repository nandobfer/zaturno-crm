import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { IMPEDIMENT_LABELS } from '@/features/marketing/conversions/constants'
import { IMPEDIMENT_GUIDANCE } from '@/features/marketing/conversions/destinations/meta-whatsapp/constants'
import { assessMetaCase, standingOf, type MetaCase } from '@/features/marketing/conversions/destinations/meta-whatsapp/eligibility'
import { mappedEvent, modeFor } from '@/features/marketing/conversions/destinations/meta-whatsapp/mapping'

/** Regras da Meta Ads — WhatsApp (ZC-100): matriz de elegibilidade, prazo, mapeamento e vigência. */

const at = (day: number) => new Date(Date.UTC(2026, 11, day))
const eligible: MetaCase = {
  modo: 'transmissao',
  eventoMeta: 'Purchase',
  ocorridaEm: at(10),
  valor: { total: 100, moeda: 'BRL' },
  vinculo: { modo: 'transmissao', atencao: false, whatsappNumberId: 'n1', wabaId: 'w1' },
  numero: { ativo: true, wabaId: 'w1', phoneNumberId: 'p1' },
  comprovacao: { canal: 'whatsapp', numeroId: 'n1', canalNumero: 'meta', mensagemValida: true },
  interacao: { classificacao: 'anuncio_whatsapp', corresponde: true, ocorridaEm: at(9) },
  clique: { estado: 'ok', wabaId: 'w1', phoneNumberId: 'p1', anuncio: true },
}
const interaction = (extra: object) => ({ interacao: { ...eligible.interacao!, ...extra } })

describe('matriz de elegibilidade', () => {
  it('anúncio, comprovação e vínculo coerentes: nada impede, inclusive no mesmo instante', () => {
    expect(assessMetaCase(eligible)).toEqual([])
    expect(assessMetaCase({ ...eligible, ...interaction({ ocorridaEm: at(10) }) })).toEqual([])
  })

  it.each<[string, Partial<MetaCase>, string[]]>([
    ['sem comprovação', { comprovacao: null }, ['sem_comprovacao']],
    ['compra na loja', { comprovacao: { canal: 'outro', numeroId: null, canalNumero: null, mensagemValida: false } }, ['outro_canal']],
    ['WhatsApp Web', { comprovacao: { canal: 'whatsapp', numeroId: 'n1', canalNumero: 'web', mensagemValida: true } }, ['canal_incompativel']],
    ['conversa em outro número', { comprovacao: { canal: 'whatsapp', numeroId: 'n2', canalNumero: 'meta', mensagemValida: true } }, ['numero_divergente']],
    ['interação vencida ou eliminada', { interacao: null }, ['evidencia_indisponivel']],
    ['interação de outra oportunidade', interaction({ corresponde: false }), ['interacao_divergente']],
    ['anúncio posterior ao resultado', interaction({ ocorridaEm: at(11) }), ['interacao_divergente']],
    ['anunciante não confirmado', interaction({ classificacao: 'anunciante_nao_confirmado' }), ['vinculo_inconclusivo']],
    ['origem que não é anúncio', interaction({ classificacao: 'desconhecida' }), ['origem_incompativel']],
    ['clique não enviado pela Meta', { clique: { estado: 'sem_clique' } }, ['clique_ausente']],
    ['evidência do clique vencida', { clique: { estado: 'indisponivel' } }, ['evidencia_indisponivel']],
    ['clique recebido em outra conta', { clique: { estado: 'ok', wabaId: 'w2', phoneNumberId: 'p1', anuncio: true } }, ['conta_divergente']],
    ['clique recebido em outro número', { clique: { estado: 'ok', wabaId: 'w1', phoneNumberId: 'p2', anuncio: true } }, ['conta_divergente']],
    ['clique sem o anúncio que o gerou', { clique: { estado: 'ok', wabaId: 'w1', phoneNumberId: 'p1', anuncio: false } }, ['anunciante_nao_comprovado']],
    ['mensagem fora do intervalo ou apagada', { comprovacao: { ...eligible.comprovacao!, mensagemValida: false } }, ['mensagem_divergente']],
    ['número desativado', { numero: { ...eligible.numero!, ativo: false } }, ['numero_indisponivel']],
    ['número removido', { numero: null }, ['numero_indisponivel']],
    ['compra sem valor', { valor: null }, ['valor_ausente']],
    ['compra de valor zero', { valor: { total: 0, moeda: 'BRL' } }, ['valor_ausente']],
    ['moeda inválida', { valor: { total: 10, moeda: 'reais' } }, ['valor_ausente']],
    ['vínculo pausado', { vinculo: { ...eligible.vinculo!, modo: 'pausado' } }, ['vinculo_pausado']],
    ['vínculo com atenção', { vinculo: { ...eligible.vinculo!, atencao: true } }, ['vinculo_atencao']],
    ['vínculo removido', { vinculo: null }, ['vinculo_atencao']],
  ])('%s', (_name, change, expected) => {
    expect(assessMetaCase({ ...eligible, ...change })).toEqual(expected)
  })

  it('qualificação não exige valor, e a simulação avalia o vínculo ainda não ativado', () => {
    expect(assessMetaCase({ ...eligible, eventoMeta: 'QualifiedLead', valor: null })).toEqual([])
    expect(assessMetaCase({ ...eligible, modo: 'simulacao', vinculo: { ...eligible.vinculo!, modo: 'simulacao' } })).toEqual([])
  })

  it('toda orientação corresponde a um impedimento com texto', () => {
    for (const code of Object.keys(IMPEDIMENT_GUIDANCE)) expect(IMPEDIMENT_LABELS, code).toHaveProperty(code)
  })
})

describe('situação', () => {
  const standing = (impedimentos: string[], expirado = false) => standingOf({ impedimentos: impedimentos as never, prazo: { limiteEm: at(17), expirado } })
  it('só a comprovação deixa aguardando; o prazo encerra qualquer caso', () => {
    expect(standing([])).toBe('elegivel')
    expect(standing(['sem_comprovacao'])).toBe('aguardando')
    expect(standing(['sem_comprovacao', 'atribuicao_ausente'])).toBe('bloqueado')
    expect([standing([], true), standing(['sem_comprovacao'], true)]).toEqual(['expirado', 'expirado'])
  })
})

describe('mapeamento e modo no instante do fato', () => {
  const definitionId = new Types.ObjectId()
  const fact = (day: number, acontecimento = 'venda') => ({ acontecimento, ocorridaEm: at(day), eventos: [{ definitionId, versao: 1, nome: 'Qualquer nome' }] }) as never
  const mapping = (eventoMeta: 'Purchase' | 'QualifiedLead', ate: Date | null = null) => ({ mapeamentos: [{ eventoMeta, definitionId, desde: at(5), ate }] })

  it('vale do início, incluído, ao fim, excluído', () => {
    const until = mapping('Purchase', at(8))
    expect([4, 5, 7, 8].map((day) => mappedEvent(until, fact(day)))).toEqual([null, 'Purchase', 'Purchase', null])
  })

  it('o acontecimento precisa ser compatível, seja qual for o nome', () => {
    expect(mappedEvent(mapping('QualifiedLead'), fact(6))).toBeNull()
    expect(mappedEvent(mapping('QualifiedLead'), fact(6, 'entrada_coluna'))).toBe('QualifiedLead')
  })

  it('nada anterior à ativação é transmitido, e o vínculo pausado não recebe fatos', () => {
    expect([9, 10].map((day) => modeFor({ modo: 'transmissao', ativadaEm: at(10) }, at(day)))).toEqual([null, 'transmissao'])
    expect(modeFor({ modo: 'simulacao', ativadaEm: null }, at(1))).toBe('simulacao')
    expect(modeFor({ modo: 'pausado', ativadaEm: null }, at(1))).toBeNull()
  })
})
