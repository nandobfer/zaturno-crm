import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  companies: vi.fn(),
  tokenFind: vi.fn(),
  tokenFindOne: vi.fn(),
  tokenUpdateOne: vi.fn(),
  tokenFindOneAndUpdate: vi.fn(),
  tokenSave: vi.fn(),
  lastToken: null as Record<string, unknown> | null,
  recordAudit: vi.fn(),
  publish: vi.fn(),
  getAuthContext: vi.fn(),
}))
const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/db/models/Company', () => ({ Company: { find: (filter: unknown) => chain(mocks.companies(filter)) } }))
vi.mock('@/lib/db/models/CompanyApiToken', () => {
  function CompanyApiToken(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'cccccccccccccccccccccccc', createdAt: new Date('2026-10-02T10:00:00Z') })
    mocks.lastToken = this
  }
  CompanyApiToken.prototype.set = vi.fn()
  CompanyApiToken.prototype.save = function () {
    return mocks.tokenSave(this)
  }
  CompanyApiToken.prototype.toObject = function () {
    return { ...this }
  }
  Object.assign(CompanyApiToken, {
    find: (filter: unknown) => chain(mocks.tokenFind(filter)),
    findOne: (filter: unknown) => chain(mocks.tokenFindOne(filter)),
    updateOne: mocks.tokenUpdateOne,
    findOneAndUpdate: (...args: unknown[]) => chain(mocks.tokenFindOneAndUpdate(...args)),
  })
  return { CompanyApiToken }
})

import { createSystemApiToken, revokeSystemApiToken, updateSystemApiToken } from '@/features/data-sources/services/system-api-tokens'
import { listApiTokens } from '@/features/data-sources/services/api-tokens'
import { GET } from '@/features/integrations/routes/crm_api/tokens/route'
import type { CompanyContext } from '@/lib/auth/context'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'
const actor = { userId: 'u1', authId: 'k1' }
const companyRows = (ids: string[]) => ids.map((id) => ({ _id: id, nome: id === A ? 'Órbita Pneus' : 'Órbita Veículos', slug: id === A ? 'orbita-pneus' : 'orbita-veiculos' }))
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.companies.mockImplementation((filter: { _id?: { $in: unknown[] } }) => companyRows((filter._id?.$in ?? [A, B]).map(String).filter((id) => id === A || id === B)))
})

describe('tokens do sistema da API de entrada', () => {
  it('gera crm_sys_… sem empresa dona e com as empresas escolhidas; guarda só o hash, audita e avisa cada empresa', async () => {
    const { token, item } = await createSystemApiToken(actor, { nome: 'ERP do grupo', entidades: ['clientes'], empresas: [A, B, A] })
    expect(token).toMatch(/^crm_sys_[A-Za-z0-9_-]{43}$/)
    expect(mocks.lastToken).toMatchObject({ companyId: null, prefixo: token.slice(0, 16), hash: hash(token) })
    expect((mocks.lastToken!.companyIds as unknown[]).map(String)).toEqual([A, B])
    expect(item.empresas.map((empresa) => empresa.slug)).toEqual(['orbita-pneus', 'orbita-veiculos'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'TokenApiEntrada', acao: 'CRIAR', depois: expect.objectContaining({ sistema: true, empresas: [A, B] }) }))
    expect(mocks.publish.mock.calls.map(([event]) => event.companyId)).toEqual([A, B])
  })

  it('empresa inexistente na lista → 422 e nada é gravado', async () => {
    await expect(createSystemApiToken(actor, { nome: 'ERP', entidades: ['clientes'], empresas: [A, 'dddddddddddddddddddddddd'] })).rejects.toMatchObject({ status: 422, code: 'COMPANY_NOT_FOUND' })
    expect(mocks.tokenSave).not.toHaveBeenCalled()
  })

  it('editar troca empresas e entidades (o valor não muda) e avisa quem entrou e quem saiu; revogar avisa as empresas', async () => {
    mocks.tokenFindOne.mockReturnValue({ _id: 's1', companyId: null, companyIds: [A], nome: 'ERP', prefixo: 'crm_sys_x', entidades: ['clientes'] })
    const updated = await updateSystemApiToken(actor, 'cccccccccccccccccccccccc', { empresas: [B], entidades: ['clientes', 'produtos'] })
    expect(mocks.tokenFindOne).toHaveBeenCalledWith({ _id: 'cccccccccccccccccccccccc', companyId: null, revogadoEm: null })
    expect(updated.empresas.map((empresa) => empresa.id)).toEqual([B])
    expect(mocks.publish.mock.calls.map(([event]) => event.companyId)).toEqual([A, B])

    mocks.publish.mockClear()
    mocks.tokenFindOneAndUpdate.mockReturnValue({ nome: 'ERP', prefixo: 'crm_sys_x', companyIds: [B] })
    await revokeSystemApiToken(actor, 'cccccccccccccccccccccccc')
    expect(mocks.tokenFindOneAndUpdate.mock.calls[0]![0]).toEqual({ _id: 'cccccccccccccccccccccccc', companyId: null, revogadoEm: null })
    expect(mocks.publish.mock.calls.map(([event]) => event.companyId)).toEqual([B])
  })

  it('a empresa vê os tokens dela e os do sistema que a alcançam, estes marcados como do sistema', async () => {
    mocks.tokenFind.mockReturnValue([
      { _id: 't1', companyId: A, nome: 'ERP da empresa', prefixo: 'crm_a', entidades: ['clientes'] },
      { _id: 's1', companyId: null, companyIds: [A, B], nome: 'ERP do grupo', prefixo: 'crm_sys_a', entidades: ['clientes'] },
    ])
    const list = await listApiTokens({ companyId: A } as unknown as CompanyContext)
    expect(mocks.tokenFind).toHaveBeenCalledWith({ $or: [{ companyId: A }, { companyIds: A }], revogadoEm: null })
    expect(list.map((token) => [token.nome, token.sistema])).toEqual([['ERP da empresa', false], ['ERP do grupo', true]])
  })

  it('rota exige integrations.crm_api.tokens (403 sem ela)', async () => {
    mocks.getAuthContext.mockResolvedValue({ userId: 'u1', authId: 'k1', can: (key: string) => key === 'integrations.crm_api.view', canAny: () => true, isAdministrator: false })
    expect((await GET(new NextRequest('http://x/api/integrations/crm_api/tokens'), { params: Promise.resolve({}) })).status).toBe(403)
    mocks.getAuthContext.mockResolvedValue({ userId: 'u1', authId: 'k1', can: (key: string) => key === 'integrations.crm_api.tokens', canAny: () => true, isAdministrator: false })
    mocks.tokenFind.mockReturnValue([])
    expect((await GET(new NextRequest('http://x/api/integrations/crm_api/tokens'), { params: Promise.resolve({}) })).status).toBe(200)
  })
})
