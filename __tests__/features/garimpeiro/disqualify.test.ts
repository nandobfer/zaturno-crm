import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lead: vi.fn(),
  settings: vi.fn(),
  move: vi.fn(),
  reasonFindOne: vi.fn(),
  reasonCreate: vi.fn(),
  reasonUpdate: vi.fn(),
  leadUpdate: vi.fn(),
  clientUpdate: vi.fn(),
  event: vi.fn(),
  audit: vi.fn(),
  after: vi.fn(),
  refine: vi.fn(),
  board: { colunas: [] },
  validColumn: vi.fn(),
  reasonDelete: vi.fn(),
  leadFind: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroReason', () => ({
  GarimpeiroReason: { findOne: (...a: unknown[]) => ({ lean: async () => mocks.reasonFindOne(...a) }), create: mocks.reasonCreate, updateOne: mocks.reasonUpdate, deleteOne: mocks.reasonDelete },
}))
vi.mock('@/lib/db/models/Lead', () => ({
  Lead: {
    findOneAndUpdate: (...a: unknown[]) => ({ lean: async () => mocks.leadUpdate(...a) }),
    find: (filter: unknown) => {
      mocks.leadFind(filter)
      return { sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }) }
    },
    countDocuments: async () => 0,
  },
}))
vi.mock('@/lib/db/models/Client', () => ({ Client: { updateOne: mocks.clientUpdate, find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.after }))
vi.mock('@/features/funnel/services/lead-access', () => ({ findScopedLead: mocks.lead, publishLeadMoved: vi.fn(), recordLeadEvent: mocks.event }))
vi.mock('@/features/funnel/services/funnel-board-service', () => ({ getFunnelBoard: async () => mocks.board }))
vi.mock('@/features/funnel/services/lead-query', () => ({ getLeadCard: async (_ctx: unknown, id: string) => ({ id }) }))
vi.mock('@/features/funnel/services/lead-service', () => ({ moveScopedLead: mocks.move }))
vi.mock('@/features/garimpeiro/services/settings-store', () => ({ loadGarimpeiroSettings: mocks.settings }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ assertCanView: vi.fn(), isTargetColumnValid: (...a: unknown[]) => mocks.validColumn(...a) }))
vi.mock('@/features/garimpeiro/services/reason-service', () => ({ refineReason: mocks.refine, listActiveReasonsForFunnel: async () => [] }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishGarimpeiroEvent: vi.fn() }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))

import { disqualifyLead, listDisqualified } from '@/features/garimpeiro/services/disqualify-service'

const LEAD = '0000000000000000000000a1'
const REASON = { _id: 'r0r0r0r0r0r0r0r0r0r0r0r0', texto: 'Rede de franquias: compra centralizada', barradas: 2 }
const ctx = (can: string[] = ['funnel.mark_lost', 'funnel.move']) => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', auth: { userId: 'u1', authId: 'a1' }, can: (key: string) => can.includes(key) }) as never
const garimpado = (over: Record<string, unknown> = {}) => ({ _id: LEAD, clientId: 'c1', etapa: 'col-ia', garimpagem: { runId: 'run', em: new Date(), desqualificacao: null }, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.lead.mockResolvedValue(garimpado())
  mocks.settings.mockResolvedValue({ desqualificacao: { acao: 'perdido', coluna: null } })
  mocks.move.mockImplementation(async (_ctx: unknown, lead: Record<string, unknown>, input: { etapa: string }) => ({ ...lead, etapa: input.etapa }))
  mocks.reasonFindOne.mockResolvedValue(REASON)
  mocks.reasonCreate.mockImplementation(async (doc: Record<string, unknown>) => ({ toObject: () => ({ _id: 'novo0000000000000000000', barradas: 0, ...doc }) }))
  mocks.leadUpdate.mockImplementation(async () => garimpado({ etapa: 'perdido' }))
  mocks.validColumn.mockReturnValue(true)
})

describe('desqualificar lead do Agente Garimpeiro', () => {
  it('só lead garimpado (422) e não desqualificado duas vezes (409)', async () => {
    mocks.lead.mockResolvedValueOnce(garimpado({ garimpagem: undefined }))
    await expect(disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })).rejects.toMatchObject({ status: 422, code: 'LEAD_NOT_GARIMPADO' })
    mocks.lead.mockResolvedValueOnce(garimpado({ garimpagem: { runId: 'run', em: new Date(), desqualificacao: { texto: 'x' } } }))
    await expect(disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })).rejects.toMatchObject({ status: 409 })
  })

  it('Perdido: marca como perdido com o motivo, barra o cliente e conta o motivo', async () => {
    const result = await disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })
    expect(result.acao).toBe('perdido')
    expect(mocks.move).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ etapa: 'perdido', caminho: 'card', motivoPerda: REASON.texto }), expect.objectContaining({ disqualify: true }))
    expect(mocks.clientUpdate).toHaveBeenCalledWith(expect.objectContaining({ _id: 'c1' }), { $set: { 'garimpagem.barrada': expect.objectContaining({ motivoId: REASON._id }) } })
    expect(mocks.reasonUpdate).toHaveBeenCalledWith({ _id: REASON._id }, { $inc: { barradas: 1 } })
    expect(mocks.event).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'desqualificacao', justificativa: REASON.texto }))
  })

  it('Perdido com o lead já em Perdido: só registra o motivo', async () => {
    mocks.lead.mockResolvedValue(garimpado({ etapa: 'perdido' }))
    await disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })
    expect(mocks.move).not.toHaveBeenCalled()
    expect(mocks.leadUpdate).toHaveBeenCalled()
  })

  it('Mover: vai para a coluna com o motivo como justificativa; coluna excluída vale como Manter com aviso', async () => {
    mocks.settings.mockResolvedValue({ desqualificacao: { acao: 'mover', coluna: 'col-desq' } })
    await disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })
    expect(mocks.move).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ etapa: 'col-desq', justificativa: REASON.texto }), expect.anything())

    mocks.move.mockClear()
    mocks.validColumn.mockReturnValue(false)
    const result = await disqualifyLead(ctx(), LEAD, { motivoId: REASON._id })
    expect(result.acao).toBe('manter')
    expect(result.aviso).toMatch(/não existe mais/)
    expect(mocks.move).not.toHaveBeenCalled()
  })

  it('permissão conforme a ação: Perdido sem funnel.mark_lost → 403, sem gravar', async () => {
    await expect(disqualifyLead(ctx(['funnel.move']), LEAD, { motivoId: REASON._id })).rejects.toMatchObject({ status: 403 })
    expect(mocks.reasonCreate).not.toHaveBeenCalled()
    expect(mocks.leadUpdate).not.toHaveBeenCalled()
  })

  it('motivo novo é gravado na hora com o texto da pessoa e a redação fica para depois da resposta', async () => {
    mocks.reasonFindOne.mockResolvedValue(null)
    mocks.settings.mockResolvedValue({ desqualificacao: { acao: 'manter', coluna: null } })
    await disqualifyLead(ctx(), LEAD, { texto: 'Só vende no atacado para revenda' })
    expect(mocks.reasonCreate).toHaveBeenCalledWith(expect.objectContaining({ texto: 'Só vende no atacado para revenda', origem: 'pessoa', autorId: 'u1' }))
    expect(mocks.after).toHaveBeenCalledWith('garimpeiro-motivo', expect.any(Function))
    expect(mocks.move).not.toHaveBeenCalled()
  })
})

describe('desqualificar: permissão por ação, motivo só depois da ação e escopo de filial', () => {
  it.each([
    ['perdido', 'funnel.move'],
    ['mover', 'funnel.mark_lost'],
    ['manter', 'funnel.mark_lost'],
  ] as const)('ação %s sem a permissão dela (só com %s) → 403, sem gravar motivo, lead nem cliente', async (acao, outra) => {
    mocks.settings.mockResolvedValue({ desqualificacao: { acao, coluna: acao === 'mover' ? 'col-desq' : null } })
    mocks.reasonFindOne.mockResolvedValue(null)
    await expect(disqualifyLead(ctx([outra]), LEAD, { texto: 'Rede de franquias' })).rejects.toMatchObject({ status: 403 })
    expect(mocks.reasonCreate).not.toHaveBeenCalled()
    expect(mocks.leadUpdate).not.toHaveBeenCalled()
    expect(mocks.clientUpdate).not.toHaveBeenCalled()
    expect(mocks.move).not.toHaveBeenCalled()
  })

  it('a ação no funil recusada com texto novo não deixa motivo criado', async () => {
    mocks.reasonFindOne.mockResolvedValue(null)
    mocks.move.mockRejectedValue(Object.assign(new Error('Transição inválida'), { status: 422 }))
    await expect(disqualifyLead(ctx(), LEAD, { texto: 'Só vende no atacado' })).rejects.toThrow('Transição inválida')
    expect(mocks.reasonCreate).not.toHaveBeenCalled()
    expect(mocks.audit).not.toHaveBeenCalled()
    expect(mocks.after).not.toHaveBeenCalled()
  })

  it('corrida (lead já desqualificado por outra pessoa): o motivo recém-criado é removido', async () => {
    mocks.reasonFindOne.mockResolvedValue(null)
    mocks.settings.mockResolvedValue({ desqualificacao: { acao: 'manter', coluna: null } })
    mocks.leadUpdate.mockResolvedValue(null)
    await expect(disqualifyLead(ctx(), LEAD, { texto: 'Só vende no atacado' })).rejects.toMatchObject({ status: 409 })
    expect(mocks.reasonDelete).toHaveBeenCalledWith({ _id: 'novo0000000000000000000', barradas: 0 })
  })

  it('a lista de desqualificados segue o escopo de filial de garimpeiro.view', async () => {
    const scopedFilter = vi.fn(async () => ({ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', filialId: { $in: ['f1'] } }))
    const result = await listDisqualified({ ...(ctx() as object), scopedFilter } as never)
    expect(scopedFilter).toHaveBeenCalledWith('garimpeiro.view', { filial: 'filialId' })
    expect(mocks.leadFind).toHaveBeenCalledWith(expect.objectContaining({ filialId: { $in: ['f1'] } }))
    expect(result).toEqual({ items: [], total: 0 })
  })
})
