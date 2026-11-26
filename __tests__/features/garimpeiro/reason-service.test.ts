import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  find: vi.fn(),
  create: vi.fn(),
  reasonUpdate: vi.fn(),
  leadUpdateMany: vi.fn(),
  audit: vi.fn(),
  publish: vi.fn(),
  generate: vi.fn(),
  configure: vi.fn(),
  lastFilter: null as Record<string, unknown> | null,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/GarimpeiroReason', () => ({
  GarimpeiroReason: {
    findOne: (filter: Record<string, unknown>) => {
      mocks.lastFilter = filter
      return { lean: async () => mocks.findOne(filter) }
    },
    find: () => ({ sort: () => ({ limit: () => ({ lean: async () => mocks.find() }) }) }),
    create: mocks.create,
    updateOne: mocks.reasonUpdate,
  },
}))
vi.mock('@/lib/db/models/Lead', () => ({ Lead: { updateMany: mocks.leadUpdateMany } }))
vi.mock('@/lib/db/models/Client', () => ({ Client: { updateMany: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/ai/generate', () => ({ generateAi: mocks.generate }))
vi.mock('@/features/ai/server/settings', () => ({ loadAiFeature: vi.fn() }))
vi.mock('@/features/garimpeiro/services/events', () => ({ publishGarimpeiroEvent: mocks.publish }))
vi.mock('@/features/garimpeiro/services/settings-service', () => ({ assertCanView: vi.fn(), assertCanConfigure: mocks.configure }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => new Map() }))

import { Types } from 'mongoose'
import { DomainError } from '@/lib/auth/company-route'
import { createReasonManually, updateReasonText } from '@/features/garimpeiro/services/reason-service'

/** ZC-52: cadastro e edição manual dos motivos de desqualificação. */

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const REASON_ID = 'b0b0b0b0b0b0b0b0b0b0b0b0'
const ctx = { companyId: COMPANY, auth: { userId: 'u1', authId: 'a1' } } as never
const reason = (over: Record<string, unknown> = {}) => ({ _id: new Types.ObjectId(REASON_ID), texto: 'Rede de franquias', textoOriginal: null, origem: 'pessoa', autorId: 'u1', criadoEm: new Date(), arquivado: false, barradas: 3, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.configure.mockResolvedValue(undefined)
  mocks.findOne.mockResolvedValue(null)
  mocks.find.mockResolvedValue([])
  mocks.create.mockImplementation(async (doc: Record<string, unknown>) => ({ _id: new Types.ObjectId(), ...doc }))
})

describe('cadastro manual de motivo', () => {
  it('grava o texto da pessoa (origem pessoa, autor, 0 barradas), audita, publica e não passa pela IA', async () => {
    await createReasonManually(ctx, { texto: '  Empresa que não vende para o nosso público ' })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ texto: 'Empresa que não vende para o nosso público', textoOriginal: null, origem: 'pessoa', autorId: 'u1', barradas: 0 }))
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'MotivoDesqualificacao', acao: 'CRIAR', depois: { texto: 'Empresa que não vende para o nosso público', origem: 'pessoa' } }))
    expect(mocks.publish).toHaveBeenCalledWith(COMPANY, 'garimpeiro-reasons-updated', {})
    expect(mocks.generate).not.toHaveBeenCalled()
  })

  it('texto repetido de um motivo ativo (outra caixa, caracteres especiais) → 409 REASON_ALREADY_EXISTS no campo, sem gravar', async () => {
    mocks.findOne.mockResolvedValue(reason({ texto: 'Revenda (só internet)?' }))
    const error = (await createReasonManually(ctx, { texto: 'revenda (SÓ internet)?' }).catch((err) => err)) as DomainError
    expect(error).toBeInstanceOf(DomainError)
    expect([error.status, error.code]).toEqual([409, 'REASON_ALREADY_EXISTS'])
    expect(error.details).toEqual({ fieldErrors: [{ field: 'texto', reason: 'Esse motivo já está cadastrado' }], motivoId: REASON_ID })
    const regex = mocks.lastFilter?.texto as RegExp
    expect(regex.test('REVENDA (só internet)?')).toBe(true)
    expect(regex.test('Revenda xsó internetx')).toBe(false)
    expect(mocks.lastFilter).toMatchObject({ arquivado: false, mescladoEm: null })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('sem garimpeiro.configure com todas as filiais → 403 antes de qualquer gravação', async () => {
    mocks.configure.mockRejectedValue(new DomainError(403, 'Sem permissão', 'FORBIDDEN'))
    await expect(createReasonManually(ctx, { texto: 'Rede de franquias' })).rejects.toMatchObject({ status: 403 })
    await expect(updateReasonText(ctx, REASON_ID, 'Outro texto')).rejects.toMatchObject({ status: 403 })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.reasonUpdate).not.toHaveBeenCalled()
  })
})

describe('edição do texto do motivo', () => {
  it('grava, leva o texto aos leads barrados, audita antes/depois e publica', async () => {
    mocks.findOne.mockResolvedValueOnce(reason()).mockResolvedValueOnce(null)
    await updateReasonText(ctx, REASON_ID, 'Redes de franquias com compra centralizada')
    expect(mocks.reasonUpdate).toHaveBeenCalledWith({ _id: new Types.ObjectId(REASON_ID) }, { $set: { texto: 'Redes de franquias com compra centralizada' } })
    expect(mocks.leadUpdateMany).toHaveBeenCalledWith({ companyId: new Types.ObjectId(COMPANY), 'garimpagem.desqualificacao.motivoId': new Types.ObjectId(REASON_ID) }, { $set: { 'garimpagem.desqualificacao.texto': 'Redes de franquias com compra centralizada' } })
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'ATUALIZAR', antes: { texto: 'Rede de franquias' }, depois: { texto: 'Redes de franquias com compra centralizada' } }))
    expect(mocks.publish).toHaveBeenCalledTimes(1)
  })

  it('a deduplicação ignora o próprio motivo e recusa o texto de outro ativo', async () => {
    mocks.findOne.mockResolvedValueOnce(reason()).mockResolvedValueOnce(reason({ _id: new Types.ObjectId(), texto: 'Atacarejo' }))
    await expect(updateReasonText(ctx, REASON_ID, 'atacarejo')).rejects.toMatchObject({ status: 409, code: 'REASON_ALREADY_EXISTS' })
    expect(mocks.lastFilter).toMatchObject({ _id: { $ne: new Types.ObjectId(REASON_ID) } })
    expect(mocks.reasonUpdate).not.toHaveBeenCalled()
  })

  it('motivo redigido pelo agente mantém a origem e guarda o texto anterior só se o original estiver vazio', async () => {
    mocks.findOne.mockResolvedValueOnce(reason({ origem: 'agente', textoOriginal: null })).mockResolvedValueOnce(null)
    await updateReasonText(ctx, REASON_ID, 'Texto novo da pessoa')
    expect(mocks.reasonUpdate).toHaveBeenLastCalledWith(expect.anything(), { $set: { texto: 'Texto novo da pessoa', textoOriginal: 'Rede de franquias' } })
    mocks.findOne.mockResolvedValueOnce(reason({ origem: 'agente', textoOriginal: 'franquia nao' })).mockResolvedValueOnce(null)
    await updateReasonText(ctx, REASON_ID, 'Outro texto da pessoa')
    expect(mocks.reasonUpdate).toHaveBeenLastCalledWith(expect.anything(), { $set: { texto: 'Outro texto da pessoa' } })
  })

  it('texto igual não grava; motivo mesclado, de outra empresa ou id inválido → 404', async () => {
    mocks.findOne.mockResolvedValueOnce(reason())
    await updateReasonText(ctx, REASON_ID, ' Rede de franquias ')
    expect(mocks.reasonUpdate).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
    mocks.findOne.mockResolvedValueOnce(null)
    await expect(updateReasonText(ctx, REASON_ID, 'Outro texto')).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
    expect(mocks.lastFilter).toMatchObject({ companyId: new Types.ObjectId(COMPANY), mescladoEm: null })
    await expect(updateReasonText(ctx, 'xyz', 'Outro texto')).rejects.toMatchObject({ status: 404 })
  })
})
