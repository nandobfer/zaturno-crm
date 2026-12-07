import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  settings: null as Record<string, unknown> | null,
  update: vi.fn(),
  audit: vi.fn(),
  global: vi.fn(),
  board: { colunas: [{ key: 'col-ia', tipo: 'andamento' }, { key: 'convertido', tipo: 'convertido' }] },
  plan: vi.fn(),
  motor: vi.fn(),
  feature: { motorBusca: 'exa', motoresReserva: [] } as Record<string, unknown>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroSettings', () => ({ GarimpeiroSettings: { updateOne: mocks.update } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/features/ai/server/settings', () => ({ isGarimpeiroGlobalOn: mocks.global, loadAiFeature: async () => ({ settings: mocks.feature }) }))
vi.mock('@/features/funnel/services/funnel-board-service', () => ({ getFunnelBoard: async () => mocks.board }))
vi.mock('@/features/funnel/board', () => ({ isProgressColumn: (board: typeof mocks.board, key: string) => board.colunas.some((c) => c.key === key && c.tipo === 'andamento') }))
vi.mock('@/features/users/services/company-members', () => ({ isCompanyMember: async () => true }))
// ZC-85: a prontidão dos motores é a real; só a chave do Exa.ai vem do mock.
vi.mock('@/lib/integrations/config', async (importOriginal) => ({ ...(await importOriginal<object>()), getIntegration: async () => ({ values: (await mocks.motor()) ? { apiKey: 'exa-key' } : {} }) }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishGarimpeiroEvent: vi.fn() }))
vi.mock('@/features/garimpeiro/services/plan', () => ({ garimpeiroPlanAvailability: mocks.plan }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({ loadGarimpeiroSettings: async () => mocks.settings }))

import { Types } from 'mongoose'
import { deleteCriterion, getGarimpeiroSettings, reorderCriteria, toggleGarimpeiro } from '@/features/garimpeiro/services/settings-service'

const USED = new Types.ObjectId()
const FRESH = new Types.ObjectId()
const ctx = (can: string[] = ['garimpeiro.view', 'garimpeiro.configure'], filial: 'global' | 'restrito' = 'global') =>
  ({
    companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    auth: { userId: 'u1', authId: 'a1' },
    can: (key: string) => can.includes(key),
    scope: async () => ({ allowed: true, dimensions: { filial: { kind: filial } } }),
  }) as never

const base = (over: Record<string, unknown> = {}) => ({
  ativo: false,
  criterios: [
    { _id: USED, nome: 'Atacadista', descricao: '', peso: 40, arquivado: false, usadoEm: new Date() },
    { _id: FRESH, nome: 'Usa WhatsApp', descricao: '', peso: 30, arquivado: false, usadoEm: null },
  ],
  pontuacaoMinima: 50,
  colunaDestino: 'col-ia',
  responsavelId: null,
  desqualificacao: { acao: 'perdido', coluna: null },
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = base()
  mocks.global.mockResolvedValue(true)
  mocks.plan.mockResolvedValue({ available: true, reason: null })
  mocks.motor.mockResolvedValue(true)
  mocks.feature = { motorBusca: 'exa', motoresReserva: [] }
  mocks.update.mockResolvedValue({})
})

describe('configuração do Agente Garimpeiro na empresa', () => {
  it('liga com tudo pronto, grava e audita', async () => {
    await toggleGarimpeiro(ctx(), { ativo: true })
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ ativo: true }) }))
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'AgenteGarimpeiro', depois: expect.objectContaining({ evento: 'ligar' }) }))
  })

  it('ligar recusa (422) com a lista do que falta: mínima acima do total, coluna que não é de andamento, plano', async () => {
    mocks.settings = base({ pontuacaoMinima: 200, colunaDestino: 'convertido' })
    mocks.plan.mockResolvedValue({ available: false, reason: 'O Agente Garimpeiro não está disponível no plano da empresa' })
    const error = await toggleGarimpeiro(ctx(), { ativo: true }).catch((err: unknown) => err)
    expect(error).toMatchObject({ status: 422, code: 'GARIMPEIRO_MISSING_REQUIREMENTS' })
    const codes = (error as { details: { faltando: Array<{ codigo: string }> } }).details.faltando.map((item) => item.codigo)
    expect(codes).toEqual(['plano', 'minima', 'coluna'])
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('motores de busca (ZC-85): pendência "motor" só quando nenhum motor da lista está pronto, apontando o Exa.ai', async () => {
    mocks.motor.mockResolvedValue(false)
    const error = await toggleGarimpeiro(ctx(), { ativo: true }).catch((err: unknown) => err)
    const faltando = (error as { details: { faltando: Array<{ codigo: string; mensagem: string }> } }).details.faltando
    expect(faltando).toEqual([expect.objectContaining({ codigo: 'motor', mensagem: expect.stringContaining('configure o Exa.ai') })])

    mocks.feature = { motorBusca: 'exa', motoresReserva: ['nativo'] }
    const dto = await getGarimpeiroSettings(ctx())
    expect(dto.pendencias).toEqual([])
    expect(dto.motoresBusca).toEqual([
      { id: 'exa', label: 'Exa.ai', pronto: false },
      { id: 'nativo', label: 'Nativo', pronto: true },
    ])
  })

  it('global desligado: não liga (409), mas desligar continua permitido', async () => {
    mocks.global.mockResolvedValue(false)
    await expect(toggleGarimpeiro(ctx(), { ativo: true })).rejects.toMatchObject({ status: 409, code: 'GARIMPEIRO_GLOBAL_OFF' })
    mocks.settings = base({ ativo: true })
    await toggleGarimpeiro(ctx(), { ativo: false })
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('sem garimpeiro.configure → 403; com filial restrita → 403 GARIMPEIRO_SCOPE', async () => {
    await expect(toggleGarimpeiro(ctx(['garimpeiro.view']), { ativo: true })).rejects.toMatchObject({ status: 403 })
    await expect(toggleGarimpeiro(ctx(undefined, 'restrito'), { ativo: true })).rejects.toMatchObject({ status: 403, code: 'GARIMPEIRO_SCOPE' })
  })

  it('critério que já pontuou não é excluído (409); o que nunca pontuou sai', async () => {
    await expect(deleteCriterion(ctx(), String(USED))).rejects.toMatchObject({ status: 409, code: 'CRITERION_IN_USE' })
    await deleteCriterion(ctx(), String(FRESH))
    expect(mocks.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $pull: { criterios: { _id: FRESH } } }))
  })

  it('reordenar exige a lista completa e atual', async () => {
    await expect(reorderCriteria(ctx(), [String(FRESH)])).rejects.toMatchObject({ status: 409, code: 'STALE_CRITERIA' })
    await reorderCriteria(ctx(), [String(FRESH), String(USED)])
    expect(mocks.update).toHaveBeenCalled()
  })
})
