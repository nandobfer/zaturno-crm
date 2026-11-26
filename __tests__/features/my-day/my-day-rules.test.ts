import { describe, expect, it } from 'vitest'
import { compareWhoToServe, reasonLabel, whoToServeReasons, type ReasonFacts } from '@/features/my-day/utils/who-to-serve-reasons'
import { isSummaryDue, weekdaysText } from '@/features/my-day/utils/morning-summary-schedule'
import { isEmptySummary, morningSummaryMappingIssues, morningSummaryTemplateParameters, morningSummaryText, type MorningSummaryContent } from '@/features/my-day/utils/morning-summary-text'
import { morningSummarySettingsSchema, myDayPreferencesSchema } from '@/features/my-day/schemas'

const NUMBER = 'a'.repeat(24)
const facts = (overrides: Partial<ReasonFacts> = {}): ReasonFacts => ({ tarefaAtrasada: false, emRisco: false, voltaAoBolsaoEm: null, momentoRecompra: false, indicadoClassificador: false, ...overrides })

describe('Quem atender hoje — motivos e ordem', () => {
  it('cada fato vira o seu motivo, com os rótulos da issue', () => {
    const reasons = whoToServeReasons(facts({ tarefaAtrasada: true, emRisco: true, voltaAoBolsaoEm: 7, momentoRecompra: true, indicadoClassificador: true }))
    expect(reasons.map(reasonLabel)).toEqual(['Tarefa atrasada', 'Em risco', 'Volta ao Bolsão em 7 dias', 'Momento de recompra', 'Indicado pelo Classificador'])
    expect(whoToServeReasons(facts())).toEqual([])
  })

  it('mais motivos primeiro; depois o motivo mais forte, a importância e a compra mais antiga', () => {
    const client = (razaoSocial: string, motivos: ReasonFacts, nivel: 'alta' | 'baixa' = 'baixa', ultimaCompraEm: string | null = null) => ({ razaoSocial, motivos: whoToServeReasons(motivos), importancia: { nivel }, ultimaCompraEm })
    const list = [
      client('Recompra', facts({ momentoRecompra: true })),
      client('Dois motivos', facts({ emRisco: true, momentoRecompra: true })),
      client('Em risco baixa', facts({ emRisco: true }), 'baixa'),
      client('Em risco alta nova', facts({ emRisco: true }), 'alta', '2026-09-01'),
      client('Em risco alta antiga', facts({ emRisco: true }), 'alta', '2026-01-01'),
      client('Atrasada', facts({ tarefaAtrasada: true })),
    ].sort(compareWhoToServe)
    expect(list.map((item) => item.razaoSocial)).toEqual(['Dois motivos', 'Atrasada', 'Em risco alta antiga', 'Em risco alta nova', 'Em risco baixa', 'Recompra'])
  })
})

describe('Resumo matinal — horário', () => {
  const settings = { ativo: true, horario: '07:00', dias: [1, 2, 3, 4, 5] }
  // 2026-10-26 é segunda-feira; 10:00Z = 07:00 em Brasília.
  it('envia no dia marcado, a partir do horário e por até 2 horas', () => {
    expect(isSummaryDue(settings, new Date('2026-10-26T09:55:00Z'))).toBe(false)
    expect(isSummaryDue(settings, new Date('2026-10-26T10:00:00Z'))).toBe(true)
    expect(isSummaryDue(settings, new Date('2026-10-26T11:55:00Z'))).toBe(true)
    expect(isSummaryDue(settings, new Date('2026-10-26T12:00:00Z'))).toBe(false)
  })

  it('não envia fora dos dias marcados nem desligado', () => {
    expect(isSummaryDue(settings, new Date('2026-10-25T10:00:00Z'))).toBe(false)
    expect(isSummaryDue({ ...settings, ativo: false }, new Date('2026-10-26T10:00:00Z'))).toBe(false)
  })

  it('descreve os dias', () => {
    expect(weekdaysText([1, 2, 3, 4, 5])).toBe('de segunda a sexta')
    expect(weekdaysText([0, 1, 2, 3, 4, 5, 6])).toBe('todos os dias')
    expect(weekdaysText([1, 3, 5])).toBe('segunda, quarta e sexta')
  })
})

const content = (overrides: Partial<MorningSummaryContent> = {}): MorningSummaryContent => ({
  vendedorNome: 'Ana Souza',
  dataTexto: 'segunda, 26/10',
  link: 'https://crm.x/acme/meu-dia',
  compromissos: [{ inicio: '09:00', tipoNome: 'Visita', clientNome: 'Fazenda Boa Vista' }],
  tarefas: Array.from({ length: 5 }, (_, index) => ({ titulo: `Tarefa ${index + 1}`, clientNome: 'Sítio', atrasada: index === 0 })),
  tarefasTotal: 7,
  clientes: [{ nome: 'Agro Sul', motivos: [{ tipo: 'em_risco' }] }],
  clientesTotal: 1,
  ...overrides,
})

describe('Resumo matinal — mensagem', () => {
  it('texto com os três blocos, "e mais" e o link', () => {
    const text = morningSummaryText(content())
    expect(text).toContain('Bom dia, Ana!')
    expect(text).toContain('*Compromissos de hoje (1)*')
    expect(text).toContain('• 9h · Visita · Fazenda Boa Vista')
    expect(text).toContain('• Tarefa 1 · Sítio (atrasada)')
    expect(text).toContain('e mais 2')
    expect(text).toContain('• Agro Sul · Em risco')
    expect(text).toContain('Abra o Meu dia: https://crm.x/acme/meu-dia')
  })

  it('sem nada para o dia, o resumo é vazio', () => {
    expect(isEmptySummary(content({ compromissos: [], tarefas: [], tarefasTotal: 0, clientes: [], clientesTotal: 0 }))).toBe(true)
    expect(isEmptySummary(content())).toBe(false)
  })

  it('variáveis do template com os totais do dia; mapa incompleto é apontado', () => {
    const template = { header: null, body: { text: 'Olá {{1}}, hoje: {{2}} compromissos e {{3}} tarefas.' }, buttons: [{ type: 'URL' as const, text: 'Abrir', url: 'https://crm.x/{{1}}' }] }
    const variaveis = { 'body.1': { tipo: 'vendedor' as const, campo: 'primeiroNome' }, 'body.2': { tipo: 'resumo' as const, campo: 'compromissos' }, 'body.3': { tipo: 'resumo' as const, campo: 'tarefas' }, 'button.0': { tipo: 'texto' as const, valor: 'acme/meu-dia' } }
    const values = { vendedor: { nome: 'Ana Souza' }, resumo: { data: 'segunda, 26/10', compromissos: 1, tarefas: 7, clientes: 1, link: '' }, empresa: { nome: 'Acme' } }
    expect(morningSummaryTemplateParameters(template, variaveis, values)).toEqual({ parameters: { 1: 'Ana', 2: '1', 3: '7' }, headerParameters: {}, buttonParameters: [{ index: 0, subType: 'url', value: 'acme/meu-dia' }] })
    expect(morningSummaryMappingIssues(template, variaveis)).toEqual([])
    expect(morningSummaryMappingIssues(template, { 'body.1': variaveis['body.1'] })).toHaveLength(3)
  })
})

describe('Schemas', () => {
  it('padrão de 15 em 15 minutos e ao menos um dia', () => {
    expect(morningSummarySettingsSchema.safeParse({ ativo: true, horario: '07:10', dias: [1], template: null }).success).toBe(false)
    expect(morningSummarySettingsSchema.safeParse({ ativo: true, horario: '07:15', dias: [], template: null }).success).toBe(false)
    expect(morningSummarySettingsSchema.parse({ ativo: true, horario: '07:15', dias: [5, 1, 1], template: null, whatsappNumberId: NUMBER }).dias).toEqual([1, 5])
  })

  it('ZC-37: com o resumo ligado o número de envio é obrigatório; desligado, não', () => {
    const result = morningSummarySettingsSchema.safeParse({ ativo: true, horario: '07:15', dias: [1], template: null })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]).toMatchObject({ path: ['whatsappNumberId'], message: 'Escolha o número de envio' })
    expect(morningSummarySettingsSchema.safeParse({ ativo: false, horario: '07:15', dias: [1], template: null }).success).toBe(true)
  })

  it('o celular saiu das preferências: só no "Meu perfil" (#298); cliente antigo que ainda envia o campo é ignorado', () => {
    expect(myDayPreferencesSchema.parse({ receberResumo: false })).toEqual({ receberResumo: false })
    expect(myDayPreferencesSchema.parse({ celular: '(41) 99999-0000', receberResumo: true })).toEqual({ receberResumo: true })
    expect(myDayPreferencesSchema.safeParse({ celular: '(41) 99999-0000' }).success).toBe(false)
  })
})

describe('"Quem atender hoje" com Visitas (issue #51)', () => {
  it('visita vencida entra como motivo logo depois da tarefa atrasada, com os dias ou "Nunca visitado"', async () => {
    const { whoToServeReasons, reasonLabel } = await import('@/features/my-day/utils/who-to-serve-reasons')
    const reasons = whoToServeReasons({ tarefaAtrasada: true, visitaVencida: { dias: 4 }, emRisco: true, voltaAoBolsaoEm: null, momentoRecompra: false, indicadoClassificador: false })
    expect(reasons.map((reason) => reason.tipo)).toEqual(['tarefa_atrasada', 'visita_vencida', 'em_risco'])
    expect(reasonLabel(reasons[1]!)).toBe('Visita vencida há 4 dias')
    const never = whoToServeReasons({ tarefaAtrasada: false, visitaVencida: { dias: null }, emRisco: false, voltaAoBolsaoEm: null, momentoRecompra: false, indicadoClassificador: false })
    expect(reasonLabel(never[0]!)).toBe('Nunca visitado')
  })
})
