import { describe, expect, it } from 'vitest'
import { distanceLabel, distanceMeters } from '@/lib/geo/distance'
import { VISIT_DEFAULTS } from '@/features/visits/constants'
import { checkinSchema, checkoutSchema, visitSettingsSchema } from '@/features/visits/schemas'
import { nextBusinessDay, suggestNextStep } from '@/features/visits/utils/next-step'
import { overdueVisitFilter, visitCycleLabel, visitCycleState } from '@/features/visits/utils/visit-cycle'
import { answerText, visitAnswersSchema, type VisitFormField } from '@/features/visits/utils/visit-form'
import { durationLabel, newObjectId, visitDurationMinutes } from '@/features/visits/utils/visit-format'
import { visitReminderMappingIssues, visitReminderTemplateParameters } from '@/features/visits/utils/visit-reminder'

const NOW = new Date('2026-10-28T15:00:00Z')
const ciclo = { ...VISIT_DEFAULTS.ciclo }

describe('distância e raio', () => {
  it('calcula a distância em metros e formata em m ou km', () => {
    const sede = { latitude: -23.55052, longitude: -46.633308 }
    expect(distanceMeters(sede, sede)).toBe(0)
    const perto = distanceMeters(sede, { latitude: -23.5525, longitude: -46.633308 })
    expect(perto).toBeGreaterThan(200)
    expect(perto).toBeLessThan(240)
    expect(distanceLabel(180)).toBe('180 m')
    expect(distanceLabel(2400)).toBe('2,4 km')
  })
})

describe('ciclo de visita', () => {
  it('em dia, vencida com os dias além do prazo e "Nunca visitado"', () => {
    expect(visitCycleState('2026-10-20T12:00:00Z', 'alta', ciclo, NOW)).toMatchObject({ vencida: false, prazoDias: 15 })
    const late = visitCycleState('2026-10-01T12:00:00Z', 'alta', ciclo, NOW)
    expect(late).toMatchObject({ vencida: true, nunca: false, vencidaHaDias: 12 })
    expect(visitCycleLabel(late)).toBe('Visita vencida há 12 dias')
    expect(visitCycleLabel({ vencida: true, nunca: false, vencidaHaDias: 1 })).toBe('Visita vencida há 1 dia')
    const never = visitCycleState(null, 'media', ciclo, NOW)
    expect(never).toMatchObject({ vencida: true, nunca: true, vencidaHaDias: null })
    expect(visitCycleLabel(never)).toBe('Nunca visitado')
  })

  it('cliente sem cálculo de importância usa o prazo de "Sem compra"', () => {
    expect(visitCycleState('2026-08-15T12:00:00Z', null, ciclo, NOW)).toMatchObject({ vencida: false, prazoDias: 90 })
  })

  it('o filtro Mongo tem um trecho por nível, com nunca visitado incluído', () => {
    const filter = overdueVisitFilter(ciclo, NOW) as { $or: Array<{ $and: unknown[] }> }
    expect(filter.$or).toHaveLength(4)
    expect(JSON.stringify(filter.$or[0])).toContain('"ultimaVisitaEm":null')
  })
})

describe('próximo passo sugerido', () => {
  it('Sem venda: visita no ciclo; Ausente: próximo dia útil; Proposta: tarefa no prazo; Venda: nada', () => {
    expect(suggestNextStep({ resultado: 'sem_venda', hoje: '2026-10-28', prazoCicloDias: 30 })).toMatchObject({ tipo: 'visita', data: '2026-11-27' })
    expect(suggestNextStep({ resultado: 'ausente', hoje: '2026-10-30', prazoCicloDias: 30 })).toMatchObject({ tipo: 'visita', data: '2026-11-02' })
    expect(suggestNextStep({ resultado: 'proposta', hoje: '2026-10-28', prazoCicloDias: 30, proposta: { numero: 'PR-0012', validaAte: '2026-11-05' } })).toMatchObject({ tipo: 'tarefa', prazo: '2026-11-05', titulo: 'Retorno da proposta PR-0012' })
    expect(suggestNextStep({ resultado: 'proposta', hoje: '2026-10-28', prazoCicloDias: 30 })).toMatchObject({ tipo: 'tarefa', prazo: '2026-11-04' })
    expect(suggestNextStep({ resultado: 'venda', hoje: '2026-10-28', prazoCicloDias: 30 })).toBeNull()
    expect(nextBusinessDay('2026-10-31')).toBe('2026-11-02')
  })
})

describe('formulário da visita', () => {
  const fields: VisitFormField[] = [
    { id: 'a', nome: 'Área', tipo: 'numero', obrigatorio: true, opcoes: [] },
    { id: 'b', nome: 'Cultura', tipo: 'escolha', obrigatorio: true, opcoes: ['Soja', 'Milho'] },
    { id: 'c', nome: 'Obs', tipo: 'texto_longo', obrigatorio: false, opcoes: [] },
    { id: 'd', nome: 'Fotos da lavoura', tipo: 'fotos', obrigatorio: true, opcoes: [] },
    { id: 'e', nome: 'Irrigado', tipo: 'sim_nao', obrigatorio: false, opcoes: [] },
  ]

  it('aceita respostas completas e recusa obrigatório vazio e opção fora da lista', () => {
    const schema = visitAnswersSchema(fields)
    expect(schema.safeParse({ a: 120, b: 'Soja', d: ['k1'] }).success).toBe(true)
    const missing = schema.safeParse({ b: 'Arroz', d: [] })
    expect(missing.success).toBe(false)
    const paths = missing.error!.issues.map((issue) => issue.path[0])
    expect(paths).toEqual(expect.arrayContaining(['a', 'b', 'd']))
  })

  it('formata as respostas para o detalhe', () => {
    expect(answerText('sim_nao', true)).toBe('Sim')
    expect(answerText('multipla', ['A', 'B'])).toBe('A, B')
    expect(answerText('texto', '')).toBe('Não respondido')
  })
})

describe('schemas de check-in, check-out e configuração', () => {
  const base = { id: newObjectId(NOW.getTime()), clientId: '64b000000000000000000001', em: NOW.toISOString(), fotos: [] as string[] }

  it('check-in exige localização ou foto', () => {
    expect(checkinSchema.safeParse({ ...base, localizacao: null }).success).toBe(false)
    expect(checkinSchema.safeParse({ ...base, localizacao: null, fotos: ['companies/x/visits/y/f.jpg'] }).success).toBe(true)
    expect(checkinSchema.safeParse({ ...base, localizacao: { latitude: -23.5, longitude: -46.6 } }).success).toBe(true)
  })

  it('"Sem venda" exige o motivo e "Outro" exige o texto', () => {
    expect(checkoutSchema.safeParse({ em: NOW.toISOString(), resultado: 'sem_venda' }).success).toBe(false)
    expect(checkoutSchema.safeParse({ em: NOW.toISOString(), resultado: 'sem_venda', motivo: { id: 'outro' } }).success).toBe(false)
    expect(checkoutSchema.safeParse({ em: NOW.toISOString(), resultado: 'sem_venda', motivo: { id: 'outro', texto: 'Crédito' } }).success).toBe(true)
    expect(checkoutSchema.safeParse({ em: NOW.toISOString(), resultado: 'venda' }).success).toBe(true)
  })

  it('configuração: escolha precisa de 2 opções e não aceita campos com o mesmo nome', () => {
    const settings = { ativo: true, raioMetros: 300, checkinAtrasado: false, ciclo, motivosSemVenda: [{ id: 'preco', nome: 'Preço' }], lembreteTemplate: null }
    expect(visitSettingsSchema.safeParse({ ...settings, formulario: [{ id: 'a', nome: 'Cultura', tipo: 'escolha', obrigatorio: true, opcoes: ['Soja'] }] }).success).toBe(false)
    expect(
      visitSettingsSchema.safeParse({
        ...settings,
        formulario: [
          { id: 'a', nome: 'Área', tipo: 'numero', obrigatorio: false, opcoes: [] },
          { id: 'b', nome: 'área', tipo: 'texto', obrigatorio: false, opcoes: [] },
        ],
      }).success,
    ).toBe(false)
    expect(visitSettingsSchema.safeParse({ ...settings, raioMetros: 10, formulario: [] }).success).toBe(false)
  })
})

describe('duração, id do aparelho e lembrete', () => {
  it('duração em minutos e o texto', () => {
    expect(visitDurationMinutes('2026-10-28T12:00:00Z', '2026-10-28T13:20:00Z')).toBe(80)
    expect(durationLabel(80)).toBe('1 h 20 min')
    expect(durationLabel(45)).toBe('45 min')
    expect(newObjectId()).toMatch(/^[0-9a-f]{24}$/)
  })

  it('variáveis do template do lembrete e as pendências do mapa', () => {
    const template = { name: 't', language: 'pt_BR', header: null, body: { text: 'Oi {{1}}, a visita em {{2}} está aberta.' }, buttons: [] }
    const values = { vendedor: { nome: 'Ana Souza' }, visita: { cliente: 'Fazenda Boa', checkin: '09:30', link: '' }, empresa: { nome: 'Acme' } }
    const params = visitReminderTemplateParameters(template, { 'body.1': { tipo: 'vendedor', campo: 'primeiroNome' }, 'body.2': { tipo: 'visita', campo: 'cliente' } }, values)
    expect(params.parameters).toEqual({ '1': 'Ana', '2': 'Fazenda Boa' })
    expect(visitReminderMappingIssues(template, { 'body.1': { tipo: 'vendedor', campo: 'nome' } })).toHaveLength(1)
  })
})
