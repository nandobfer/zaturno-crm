import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { PROCESSING } from '@/features/marketing/conversions/constants'
import { assessForDestination, AVAILABLE_MODES, destinationKey, LOCAL_CONNECTOR, LOCAL_DESTINATION } from '@/features/marketing/conversions/destination-contract'
import { eventCreateSchema, eventUpdateSchema } from '@/features/marketing/conversions/schemas'
import { assessEligibility, type EligibilityInput } from '@/features/marketing/conversions/services/conversion-eligibility'
import { resolveReference } from '@/features/marketing/conversions/services/event-options-service'
import { matchingVersions } from '@/features/marketing/conversions/utils/event-matching'
import { occurrenceIdentity } from '@/features/marketing/conversions/utils/occurrence-identity'
import { exhausted, nextAttemptAt } from '@/features/marketing/conversions/utils/retry-policy'
import { FACTORY_POLICY } from '@/features/marketing/utils/expiration'
import { factOrigin, ruleSummary } from '@/features/marketing/conversions/utils/rule-summary'

/** Regras puras das conversões (ZC-95): vigência, identidade, elegibilidade, espera e formulário. */

const at = (day: number) => new Date(Date.UTC(2026, 10, day))
const policy = FACTORY_POLICY
const consent = (finalidade: string, day = 1, extra = {}) => ({ _id: new Types.ObjectId(), finalidade, estado: 'autorizada', manifestadaEm: at(day), registradaEm: at(day), validaAte: at(400), politicaVersao: 0, conflitoEm: null, encerramento: null, ...extra }) as never
const input = (extra: Partial<EligibilityInput> = {}): EligibilityInput => ({
  availability: { impedimento: null, ativadoEm: at(1), finalidades: ['atribuicao', 'compartilhamento'] },
  eventoAtivo: true,
  contactId: new Types.ObjectId(),
  consents: [consent('atribuicao'), consent('compartilhamento')],
  submissoes: new Set(),
  policy,
  ocorridaEm: at(10),
  now: at(11),
  ...extra,
})

describe('versão da regra', () => {
  const version = (extra = {}) => ({ acontecimento: 'entrada_coluna' as const, referencia: 'lead', ativo: true, inicio: at(5), fim: at(10), ...extra })
  it('vale a versão vigente no instante do fato, com início incluído e fim excluído', () => {
    const fact = (day: number, referencia = 'lead') => ({ acontecimento: 'entrada_coluna' as const, referencia, em: at(day) })
    const [old, current] = [version(), version({ inicio: at(10), fim: null })]
    expect(matchingVersions([old, current], fact(4))).toEqual([])
    expect(matchingVersions([old, current], fact(5))).toEqual([old])
    expect(matchingVersions([old, current], fact(10))).toEqual([current])
    expect(matchingVersions([old, current], fact(6, 'outra'))).toEqual([])
    expect(matchingVersions([version({ ativo: false })], fact(6))).toEqual([])
  })
})

describe('identidade do marco', () => {
  it('depende do fato, não do evento configurado; compromisso acompanha o próprio compromisso', () => {
    expect(occurrenceIdentity({ acontecimento: 'venda', leadId: 'l' })).toBe('venda:l')
    expect(occurrenceIdentity({ acontecimento: 'entrada_coluna', leadId: 'l', referencia: 'a' })).not.toBe(occurrenceIdentity({ acontecimento: 'entrada_coluna', leadId: 'l', referencia: 'b' }))
    expect(occurrenceIdentity({ acontecimento: 'compromisso', leadId: 'l', appointmentId: 'x' })).toBe(occurrenceIdentity({ acontecimento: 'compromisso', leadId: 'm', appointmentId: 'x' }))
  })
})

describe('elegibilidade', () => {
  it('as duas finalidades cobrem o fato: nada impede', () => {
    const { impedimentos, autorizacoes } = assessEligibility(input())
    expect(impedimentos).toEqual([])
    expect(autorizacoes).toHaveLength(2)
  })

  it('atribuição não vale por compartilhamento, e autorização posterior não vale para trás', () => {
    expect(assessEligibility(input({ consents: [consent('atribuicao')] })).impedimentos).toEqual(['compartilhamento_ausente'])
    expect(assessEligibility(input({ consents: [consent('atribuicao', 11), consent('compartilhamento')] })).impedimentos).toEqual(['atribuicao_ausente'])
    const disabled = input({ availability: { impedimento: null, ativadoEm: at(1), finalidades: ['atribuicao'] } })
    expect(assessEligibility(disabled).impedimentos).toEqual(['compartilhamento_desabilitado'])
  })

  it('plano, Marketing desligado ou religado depois do fato não usam nada do contato', () => {
    for (const availability of [
      { impedimento: 'plano_indisponivel' as const, ativadoEm: at(1), finalidades: ['atribuicao', 'compartilhamento'] },
      { impedimento: null, ativadoEm: at(11), finalidades: ['atribuicao', 'compartilhamento'] },
    ]) {
      const result = assessEligibility(input({ availability }))
      expect(result).toEqual({ impedimentos: [availability.impedimento ?? 'marketing_desligado'], autorizacoes: [] })
    }
  })

  it('evento desativado e contato não identificado aparecem juntos', () => {
    expect(assessEligibility(input({ eventoAtivo: false, contactId: null })).impedimentos).toEqual(['evento_desativado', 'contato_nao_identificado'])
  })
})

describe('novas tentativas e destino', () => {
  it('dobra a espera até o teto e para no limite', () => {
    const wait = (failures: number) => nextAttemptAt(failures, at(1), () => 0.5).getTime() - at(1).getTime()
    expect([wait(1), wait(2), wait(3), wait(19)]).toEqual([60_000, 120_000, 240_000, 3_600_000])
    expect(nextAttemptAt(19, at(1), () => 1).getTime() - at(1).getTime()).toBe(PROCESSING.esperaMaximaMs)
    expect([exhausted(19), exhausted(20)]).toEqual([false, true])
  })

  it('só a simulação está disponível e a conta faz parte do destino', () => {
    expect(AVAILABLE_MODES).toEqual(['simulacao'])
    expect(destinationKey({ ...LOCAL_DESTINATION, contaId: 'a' })).not.toBe(destinationKey({ ...LOCAL_DESTINATION, contaId: 'b' }))
  })
})

describe('avaliação comum aos destinos', () => {
  const facts = { impedimentos: [], consentimentos: [], sinais: ['contato' as const], ocorridaEm: at(1), now: at(8) }
  it('prazo e sinais mínimos de cada destino entram na elegibilidade', () => {
    const strict = { prazoDias: 7, sinaisMinimos: ['contato', 'origem_publicitaria'] as const, ajustes: [] }
    expect(assessForDestination(strict, facts)).toMatchObject({ elegivel: false, sinaisAusentes: ['origem_publicitaria'], prazo: { limiteEm: at(8), expirado: true } })
    expect(assessForDestination({ ...strict, prazoDias: 8, sinaisMinimos: ['contato'] }, facts)).toMatchObject({ elegivel: true, sinaisAusentes: [], prazo: { expirado: false } })
    expect(assessForDestination(LOCAL_CONNECTOR.capacidades, { ...facts, sinais: [] })).toMatchObject({ elegivel: true, prazo: { limiteEm: null, expirado: false } })
    expect(assessForDestination(LOCAL_CONNECTOR.capacidades, { ...facts, impedimentos: ['atribuicao_ausente'] }).elegivel).toBe(false)
  })
})

describe('formulário e textos', () => {
  it('coluna e compromisso exigem referência; edição exige a versão e alguma mudança', () => {
    const issues = eventCreateSchema.safeParse({ nome: 'Qualificado', acontecimento: 'entrada_coluna' }).error?.issues
    expect(issues?.[0]).toMatchObject({ path: ['referencia'], message: 'Escolha a coluna do funil' })
    expect(eventCreateSchema.parse({ nome: '  Venda ', acontecimento: 'venda' })).toEqual({ nome: 'Venda', descricao: '', acontecimento: 'venda', referencia: null, ativo: true })
    expect(eventUpdateSchema.safeParse({ versao: 1 }).success).toBe(false)
    expect(eventUpdateSchema.safeParse({ ativo: false }).success).toBe(false)
  })

  it('a referência ausente vira problema e nunca é trocada por outra de mesmo nome', () => {
    const options = { coluna: [{ id: 'nova', nome: 'Lead', disponivel: true, motivo: null }], tipo_compromisso: [{ id: 'visita', nome: 'Visita', disponivel: false, motivo: 'Visitas está desligado.' }] }
    expect(resolveReference(options, 'entrada_coluna', 'lead')).toMatchObject({ nome: null, problema: expect.stringContaining('não existe mais') })
    expect(resolveReference(options, 'compromisso', 'visita')).toEqual({ nome: 'Visita', problema: 'Visitas está desligado.' })
    expect(resolveReference(options, 'venda', null)).toEqual({ nome: null, problema: null })
  })

  it('usa o nome atual da coluna e a origem em linguagem comercial', () => {
    expect(ruleSummary('entrada_coluna', 'Qualificados')).toContain('“Qualificados”')
    expect(factOrigin('criacao_lead', 'inbound')).toBe('WhatsApp')
    expect(factOrigin('venda', 'card')).toBe('Cotação aceita')
  })
})
