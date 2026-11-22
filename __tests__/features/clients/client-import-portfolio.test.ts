import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planLimitsMock } from '../../helpers/plan-limits'
import { Types } from 'mongoose'

const mocks = vi.hoisted(() => ({ existing: vi.fn(), clientBulk: vi.fn(), members: vi.fn() }))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value) }
  return query
}

let clientFind = 0
vi.mock('@/features/company-plan/services/plan-limits', () => planLimitsMock())
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: () => chain([]) } }))
vi.mock('@/lib/db/models/Client', () => ({
  // 1ª consulta: clientes já cadastrados; 2ª: os gravados.
  Client: { find: () => chain(clientFind++ === 0 ? mocks.existing() : []), bulkWrite: mocks.clientBulk },
}))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: { find: () => chain([]), findOne: () => chain(null), bulkWrite: vi.fn(), distinct: vi.fn(async () => []), updateMany: vi.fn(), updateOne: vi.fn() } }))
vi.mock('@/features/users/services/company-members', () => ({ listCompanyMembers: mocks.members }))
vi.mock('@/features/data-sources/services/data-source-service', () => ({ getEntitySource: vi.fn(async () => null) }))
vi.mock('@/features/custom-fields/services/custom-field-service', () => ({ getActiveCustomFields: vi.fn(async () => []) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))

import { importClients } from '@/features/clients/services/client-import-service'
import { companyCtx, IDS } from '../../helpers/auth'

const JOAO = 'd0000000000000000000000d'
const MARIA = 'e0000000000000000000000e'
const CNPJ_A = '11222333000181'
const CNPJ_B = '11444777000161'
const row = (documento: string, vendedor: string) => ({ documento, razao_social: 'Cliente Exemplo', cidade: 'Cascavel', uf: 'PR', vendedor_e_mail: vendedor })

type Op = { updateOne: { update: { $set: Record<string, unknown>; $push?: { carteiraHistorico: Record<string, unknown> } } } }
const ops = () => mocks.clientBulk.mock.calls[0]![0] as Op[]

beforeEach(() => {
  vi.clearAllMocks()
  clientFind = 0
  mocks.members.mockResolvedValue([{ id: JOAO, email: 'joao@empresa.com.br' }, { id: MARIA, email: 'maria@empresa.com.br' }])
  mocks.existing.mockReturnValue([])
})

describe('importação de clientes — Histórico da carteira (issue #86)', () => {
  it('cliente novo com vendedor e troca de dono entram no histórico como importação de quem importou', async () => {
    mocks.existing.mockReturnValue([{ _id: new Types.ObjectId(), documento: CNPJ_B, vendedorId: new Types.ObjectId(JOAO), filialId: null, externo: null }])
    await importClients(companyCtx(['admin']), [row(CNPJ_A, 'maria@empresa.com.br'), row(CNPJ_B, 'maria@empresa.com.br')])
    const [novo, trocado] = ops()
    expect(novo!.updateOne.update.$push!.carteiraHistorico).toMatchObject({ de: null, evento: 'importacao' })
    expect(String(novo!.updateOne.update.$push!.carteiraHistorico.para)).toBe(MARIA)
    expect(String(novo!.updateOne.update.$push!.carteiraHistorico.porId)).toBe(IDS.user)
    expect(String(trocado!.updateOne.update.$push!.carteiraHistorico.de)).toBe(JOAO)
  })

  it('mesmo vendedor ou vendedor vazio na planilha: nada entra no histórico', async () => {
    mocks.existing.mockReturnValue([{ _id: new Types.ObjectId(), documento: CNPJ_B, vendedorId: new Types.ObjectId(JOAO), filialId: null, externo: null }])
    await importClients(companyCtx(['admin']), [row(CNPJ_A, ''), row(CNPJ_B, 'joao@empresa.com.br')])
    for (const op of ops()) expect(op.updateOne.update).not.toHaveProperty('$push')
    // Mesmo vendedor: o Prazo para vender cliente do Bolsão dele continua (issue #245).
    for (const op of ops()) expect(op.updateOne.update.$set).not.toHaveProperty('carteiraTeste')
  })

  it('regressão (revisão do PR #248): planilha que troca o dono encerra o prazo para vender do anterior', async () => {
    mocks.existing.mockReturnValue([{ _id: new Types.ObjectId(), documento: CNPJ_B, vendedorId: new Types.ObjectId(JOAO), filialId: null, externo: null }])
    await importClients(companyCtx(['admin']), [row(CNPJ_B, 'maria@empresa.com.br')])
    expect(ops()[0]!.updateOne.update.$set.carteiraTeste).toBeNull()
  })
})
