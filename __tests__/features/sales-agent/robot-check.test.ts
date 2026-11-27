import { describe, expect, it, vi } from 'vitest'
import { checkRobotMessage, describeRobotVerdict, robotToolRecord, type RobotCheckInput, type RobotCheckPort } from '@/features/sales-agent/engine/robot-check'
import { parseRobotJevAnswer, parseRobotTextOutput, robotJevQuestion, ROBOT_QUESTION_ID } from '@/features/sales-agent/utils/jev-robot'
import { robotCheckerOf } from '@/features/sales-agent/services/robot-check-service'
import { DEFAULT_ROBOT_CHECK, DEFAULT_SALES_AGENT_FEATURE, salesAgentFeatureSchema } from '@/features/ai/schemas'

const input = (patch: Partial<RobotCheckInput> = {}): RobotCheckInput => ({ tipo: 'text', texto: 'Olá, tudo bem?', anterior: null, respostaEntre: false, historico: [], ultimaMensagemAgente: null, ...patch })
const port = (result: Awaited<ReturnType<RobotCheckPort['check']>>): RobotCheckPort & { check: ReturnType<typeof vi.fn> } => ({ fonte: 'jev', check: vi.fn(async () => result) })

describe('checagem de robô (ZC-69)', () => {
  it('sinal do CRM decide sem chamar a IA', async () => {
    const ai = port({ ok: true, resposta: 'nao', valor: 0.1, modelo: 'jev-1' })
    const verdict = await checkRobotMessage(input({ tipo: 'unsupported', texto: null }), { confirmarIa: true, port: ai })
    expect(verdict).toEqual({ ignorada: true, motivo: 'nao_suportada', ia: null })
    expect(ai.check).not.toHaveBeenCalled()
  })

  it('IA "sim" ignora a mensagem, mesmo que o modelo do agente quisesse responder (ele nem roda)', async () => {
    const verdict = await checkRobotMessage(input(), { confirmarIa: true, port: port({ ok: true, resposta: 'sim', valor: 0.92, modelo: 'jev-1' }) })
    expect(verdict.ignorada).toBe(true)
    expect(verdict.motivo).toBe('ia')
    expect(describeRobotVerdict(verdict)).toContain('reconhecido pela IA')
  })

  it.each([
    ['nao', { ok: true, resposta: 'nao', valor: 0.1, modelo: 'jev-1' }, 'IA: não é robô 10% — respondeu'],
    ['incerto', { ok: true, resposta: 'incerto', valor: 0.45, modelo: 'jev-1' }, 'IA: incerto 45% — respondeu'],
    ['indisponível ou limite', { ok: false, error: 'limite de requisições' }, 'IA: indisponível — respondeu'],
  ] as const)('IA %s: o agente responde e o motivo fica registrado', async (_label, result, line) => {
    const verdict = await checkRobotMessage(input(), { confirmarIa: true, port: port(result as never) })
    expect(verdict.ignorada).toBe(false)
    expect(verdict.ia).not.toBeNull()
    expect(robotToolRecord(verdict).resultado).toBe(line)
  })

  it('a falha da porta (exceção) também vira "indisponível", nunca bloqueia', async () => {
    const broken: RobotCheckPort = { fonte: 'agente', check: async () => { throw new Error('rede') } }
    const verdict = await checkRobotMessage(input(), { confirmarIa: true, port: broken })
    expect(verdict).toMatchObject({ ignorada: false, ia: { resposta: 'indisponivel', falha: 'rede' } })
  })

  it('"Confirmar com a IA" desligada ou sem verificador: não consulta', async () => {
    const ai = port({ ok: true, resposta: 'sim', valor: 1, modelo: null })
    expect(await checkRobotMessage(input(), { confirmarIa: false, port: ai })).toEqual({ ignorada: false, motivo: null, ia: null })
    expect(await checkRobotMessage(input(), { confirmarIa: true, port: null })).toEqual({ ignorada: false, motivo: null, ia: null })
    expect(ai.check).not.toHaveBeenCalled()
  })

  it('JEV: mesmas faixas (sim ≥ 0,70; não ≤ 0,30) e a pergunta de robô com exemplos de IA conversando', () => {
    const answer = (noul: number) => parseRobotJevAnswer({ [ROBOT_QUESTION_ID]: { type: 'noul', noul } } as never).resposta
    expect([answer(0.7), answer(0.5), answer(0.3)]).toEqual(['sim', 'incerto', 'nao'])
    expect(parseRobotJevAnswer({})).toEqual({ resposta: 'incerto', valor: null })
    expect(JSON.stringify(robotJevQuestion('Q'))).toContain('assistente virtual')
  })

  it('modelo de texto: JSON fora do formato vale "incerto"', () => {
    expect(parseRobotTextOutput('{"robo":"sim"}')).toBe('sim')
    expect(parseRobotTextOutput('Resposta: {"robo": "nao"}')).toBe('nao')
    expect(parseRobotTextOutput('acho que é robô')).toBe('incerto')
    expect(parseRobotTextOutput('{robo: sim}')).toBe('incerto')
  })
})

describe('verificador da integração (D3/D6, dono em 27/11/2026)', () => {
  const settings = (patch: Record<string, unknown> = {}) => ({ ...DEFAULT_SALES_AGENT_FEATURE, enabled: true, provider: 'gemini' as const, model: 'g-1', ...patch })

  it('padrão JEV: usa o modelo do card "Decisões com o JEV"; com o card desligado, só os sinais do CRM', () => {
    expect(DEFAULT_ROBOT_CHECK.fonte).toBe('jev')
    expect(robotCheckerOf(settings())).toBeNull()
    expect(robotCheckerOf(settings({ jev: { enabled: true, model: 'jev-latest', fallbacks: [] } }))).toEqual({ fonte: 'jev', model: 'jev-latest', fallbackModels: [] })
  })

  it('"O mesmo do agente" usa o provedor do agente; "Outro provedor" o escolhido', () => {
    expect(robotCheckerOf(settings({ robo: { ...DEFAULT_ROBOT_CHECK, fonte: 'agente' } }))).toMatchObject({ fonte: 'agente', provider: 'gemini', model: 'g-1' })
    expect(robotCheckerOf(settings({ robo: { ...DEFAULT_ROBOT_CHECK, fonte: 'provedor', provider: 'openai', model: 'o-1' } }))).toMatchObject({ fonte: 'provedor', provider: 'openai', model: 'o-1' })
  })

  it('"Outro provedor" exige provedor e modelo ao salvar', () => {
    const parsed = salesAgentFeatureSchema.safeParse({ ...DEFAULT_SALES_AGENT_FEATURE, robo: { ...DEFAULT_ROBOT_CHECK, fonte: 'provedor' } })
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual(expect.arrayContaining(['robo.provider', 'robo.model']))
  })
})
