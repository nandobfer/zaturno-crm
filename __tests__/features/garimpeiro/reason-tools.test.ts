import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refs: vi.fn(),
  texts: vi.fn(),
  reasonInc: vi.fn(),
  prospectUpdate: vi.fn(),
  prospectFind: vi.fn(),
  clientFind: vi.fn(),
  runUpdate: vi.fn(),
  appendCandidate: vi.fn(),
  jev: vi.fn(),
  criteria: vi.fn(),
}))

const chain = (rows: () => unknown) => ({ sort: () => ({ limit: () => ({ select: () => ({ lean: async () => rows() }) }) }) })

vi.mock('@/lib/db/models/GarimpeiroProspect', () => ({ GarimpeiroProspect: { updateOne: mocks.prospectUpdate, find: () => chain(mocks.prospectFind) } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { find: () => chain(mocks.clientFind) } }))
vi.mock('@/lib/db/models/GarimpeiroReason', () => ({ GarimpeiroReason: { findOneAndUpdate: mocks.reasonInc } }))
vi.mock('@/lib/db/models/GarimpeiroRun', () => ({ GarimpeiroRun: { updateOne: mocks.runUpdate } }))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({ GarimpeiroSettings: { updateOne: vi.fn().mockResolvedValue({}) } }))
vi.mock('@/lib/ai/jev', () => ({ askJevSystemOne: mocks.jev }))
vi.mock('@/features/engramind/server/memories', () => ({ agentClient: vi.fn(), createChannelMemory: vi.fn() }))
vi.mock('@/features/garimpeiro/services/duplicates', () => ({ findDuplicate: vi.fn() }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ activeReasonRefs: mocks.refs, reasonTexts: mocks.texts }))
vi.mock('@/features/garimpeiro/services/run-service', () => ({ appendStep: vi.fn().mockResolvedValue(undefined), appendCandidate: mocks.appendCandidate, bumpConsumption: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({ activeCriteria: mocks.criteria }))
vi.mock('@/features/garimpeiro/engine/deliver', async () => ({ deliverCompany: vi.fn(), deliverInputSchema: (await import('zod')).z.object({}) }))

import { Types } from 'mongoose'
import { DEFAULT_GARIMPEIRO_FEATURE } from '@/features/ai/schemas'
import { buildGarimpeiroTools } from '@/features/garimpeiro/engine/tools'
import type { GarimpeiroTurnState } from '@/features/garimpeiro/engine/types'
import { prospectKey } from '@/features/garimpeiro/utils/scoring'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const KOMMO = { id: 'eeeeeeeeeeeeeeeeeeeeeeee', texto: 'Agência parceira de CRM concorrente (ex.: Kommo)' }
const CANDIDATA = { nome: 'Mind7Marketing', site: 'mind7.com.br' }
const KEY = prospectKey(CANDIDATA.nome, CANDIDATA.site)
const RESUMO = 'Agência de marketing digital, parceira oficial Kommo e BotConversa'

function state(over: Partial<GarimpeiroTurnState> = {}): GarimpeiroTurnState {
  return {
    runId: new Types.ObjectId(),
    companyId: COMPANY,
    ctx: { companyId: COMPANY } as never,
    feature: DEFAULT_GARIMPEIRO_FEATURE,
    settings: { pontuacaoMinima: 50 } as never,
    camposFicha: [],
    engine: {} as never,
    signal: new AbortController().signal,
    approved: new Map(),
    motivos: [{ ...KOMMO, exemplos: [{ nome: 'V4 Company', sinal: 'parceira oficial Kommo no diretório' }] }],
    cleared: new Map(),
    validWhatsapp: new Set(),
    delivered: null,
    sideEffects: false,
    buscas: { ok: 1, falhas: 0 },
    resumo: null,
    ...over,
  }
}

type Exec = (input: unknown, options: unknown) => Promise<Record<string, unknown>>
const run = (turn: GarimpeiroTurnState, name: keyof ReturnType<typeof buildGarimpeiroTools>, input: unknown) => (buildGarimpeiroTools(turn)[name].execute as unknown as Exec)(input, {})
const conferir = (turn: GarimpeiroTurnState, encaixa: 'sim' | 'nao' | 'indeterminado') =>
  run(turn, 'conferir_motivos', { ...CANDIDATA, resumo: RESUMO, avaliacoes: [{ motivoId: KOMMO.id, encaixa, justificativa: encaixa === 'sim' ? 'Selo "parceiro oficial Kommo" no rodapé' : 'Sem parceria visível' }] })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.refs.mockResolvedValue([KOMMO])
  mocks.texts.mockResolvedValue(new Map([[KOMMO.id, KOMMO.texto]]))
  mocks.reasonInc.mockResolvedValue({ _id: KOMMO.id })
  mocks.prospectUpdate.mockResolvedValue({})
  mocks.runUpdate.mockResolvedValue({ matchedCount: 0 })
  mocks.appendCandidate.mockResolvedValue(undefined)
  mocks.prospectFind.mockReturnValue([])
  mocks.clientFind.mockReturnValue([])
  mocks.criteria.mockReturnValue([{ _id: 'c1', nome: 'Canal', descricao: 'agências e parceiros de revenda', peso: 90 }])
})

describe('conferir_motivos do Agente Garimpeiro (ZC-66)', () => {
  it('encaixe no motivo: descarte com motivoId no prospect e na execução, motivo contado e candidata fora das aprovadas', async () => {
    const turn = state({ approved: new Map([[KEY, { ...CANDIDATA, total: 230, pontuacao: [], resumo: RESUMO }]]) })
    const result = await conferir(turn, 'sim')
    expect(result).toMatchObject({ encaixa: true, motivo: KOMMO.texto })
    expect(mocks.reasonInc).toHaveBeenCalledWith(expect.objectContaining({ _id: KOMMO.id, arquivado: false }), { $inc: { barradas: 1 } })
    const [filter, update] = mocks.prospectUpdate.mock.calls[0]!
    expect(filter).toMatchObject({ chave: KEY })
    expect(update.$set).toMatchObject({ resultado: 'descartada', motivo: 'desqualificacao', detalhe: 'Selo "parceiro oficial Kommo" no rodapé' })
    expect(String(update.$set.motivoId)).toBe(KOMMO.id)
    expect(mocks.appendCandidate.mock.calls[0]![1]).toMatchObject({ nome: CANDIDATA.nome, descarte: { motivo: 'desqualificacao', motivoId: KOMMO.id } })
    expect(turn.approved.has(KEY)).toBe(false)
    expect(turn.cleared.has(KEY)).toBe(false)
    // O "sim" do agente já barra: o JEV não é consultado.
    expect(mocks.jev).not.toHaveBeenCalled()
  })

  it('JEV ligado barra o "não" do agente, com a pergunta levando o motivo e as empresas já barradas', async () => {
    mocks.jev.mockResolvedValue({ answers: { [KOMMO.id]: { type: 'noul', noul: 0.95 } } })
    const turn = state({ feature: { ...DEFAULT_GARIMPEIRO_FEATURE, jev: { enabled: true, model: 'jev-latest', fallbacks: [] } } })
    expect(await conferir(turn, 'nao')).toMatchObject({ encaixa: true })
    const question = mocks.jev.mock.calls[0]![0].questions[KOMMO.id]
    expect(JSON.stringify(question)).toContain('V4 Company: parceira oficial Kommo no diretório')
    expect(mocks.prospectUpdate).toHaveBeenCalled()
    expect(turn.cleared.has(KEY)).toBe(false)
  })

  it('todos os motivos "não": libera a candidata, sem descarte', async () => {
    const turn = state()
    expect(await conferir(turn, 'nao')).toMatchObject({ encaixa: false })
    expect(turn.cleared.get(KEY)).toEqual({ resumo: RESUMO, motivos: [KOMMO.id] })
    expect(mocks.prospectUpdate).not.toHaveBeenCalled()
    expect(mocks.reasonInc).not.toHaveBeenCalled()
  })

  it('indeterminado não libera; motivo sem resposta é recusado', async () => {
    const turn = state()
    expect(await conferir(turn, 'indeterminado')).toMatchObject({ encaixa: 'indeterminado' })
    expect(turn.cleared.has(KEY)).toBe(false)
    const incompleta = await run(turn, 'conferir_motivos', { ...CANDIDATA, resumo: RESUMO, avaliacoes: [] })
    expect(incompleta).toMatchObject({ faltando: [KOMMO.id] })
    expect(mocks.prospectUpdate).not.toHaveBeenCalled()
  })
})

describe('pontuar_candidata exige a conferência (ZC-66)', () => {
  const pontuar = (turn: GarimpeiroTurnState) => run(turn, 'pontuar_candidata', { ...CANDIDATA, resumo: RESUMO, avaliacoes: [{ criterioId: 'c1', atende: true, justificativa: 'Agência' }] })

  it('com motivos ativos e sem conferência, recusa sem pontuar', async () => {
    const turn = state()
    expect(await pontuar(turn)).toMatchObject({ erro: expect.stringContaining('conferir_motivos') })
    expect(turn.approved.size).toBe(0)
    expect(mocks.appendCandidate).not.toHaveBeenCalled()
  })

  it('liberada na conferência (ou sem motivos ativos), pontua e guarda o resumo', async () => {
    const turn = state()
    await conferir(turn, 'nao')
    expect(await pontuar(turn)).toMatchObject({ aprovada: true, total: 90 })
    expect(turn.approved.get(KEY)?.resumo).toBe(RESUMO)
    const semMotivos = state({ motivos: [] })
    expect(await pontuar(semMotivos)).toMatchObject({ aprovada: true })
  })
})

describe('pontuar_candidata usa o limiar de critérios do JEV (ZC-66)', () => {
  const jevOn = (criterios: { nao: number; sim: number }, motivos: { nao: number; sim: number }) =>
    state({ motivos: [], feature: { ...DEFAULT_GARIMPEIRO_FEATURE, jev: { enabled: true, model: 'jev-latest', fallbacks: [] }, jevLimiares: { criterios, motivos } } })
  const pontuarNao = (turn: GarimpeiroTurnState) => run(turn, 'pontuar_candidata', { ...CANDIDATA, resumo: RESUMO, avaliacoes: [{ criterioId: 'c1', atende: false, justificativa: 'Agente acha que não' }] })

  beforeEach(() => {
    mocks.jev.mockResolvedValue({ answers: { c1: { type: 'noul', noul: 0.8 } } })
  })

  it('0,8 abaixo do "sim" de 90% dos critérios: o JEV não decide e vale o agente (mesmo com o limiar de motivos em 70%)', async () => {
    const result = await pontuarNao(jevOn({ nao: 10, sim: 90 }, { nao: 30, sim: 70 }))
    expect(result).toMatchObject({ aprovada: false, total: 0 })
    expect(mocks.appendCandidate.mock.calls[0]![1].pontuacao[0]).toMatchObject({ criterioId: 'c1', atende: false, fonte: 'modelo' })
  })

  it('0,8 acima do "sim" de 70% dos critérios: o JEV decide "sim" (mesmo com o limiar de motivos em 90%)', async () => {
    const result = await pontuarNao(jevOn({ nao: 30, sim: 70 }, { nao: 10, sim: 90 }))
    expect(result).toMatchObject({ aprovada: true, total: 90 })
    expect(mocks.appendCandidate.mock.calls[0]![1].pontuacao[0]).toMatchObject({ criterioId: 'c1', atende: true, fonte: 'jev' })
  })
})

describe('listar_ja_processadas (ZC-66)', () => {
  it('traz o motivo das descartadas e as empresas já desqualificadas no funil', async () => {
    mocks.prospectFind.mockReturnValue([{ nome: 'Agência X', site: 'x.com', resultado: 'descartada', motivo: 'desqualificacao', motivoId: new Types.ObjectId(KOMMO.id) }])
    mocks.clientFind.mockReturnValue([{ nomeFantasia: 'V4 Company', razaoSocial: 'V4', garimpagem: { barrada: { motivoId: new Types.ObjectId(KOMMO.id) } } }])
    const result = await run(state(), 'listar_ja_processadas', { busca: null })
    expect(result).toEqual({
      empresas: [{ nome: 'Agência X', site: 'x.com', resultado: 'descartada', motivo: 'desqualificacao', motivoDesqualificacao: KOMMO.texto }],
      barradas: [{ nome: 'V4 Company', motivo: KOMMO.texto }],
    })
  })
})
