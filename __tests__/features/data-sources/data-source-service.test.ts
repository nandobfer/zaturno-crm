import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findOne: vi.fn(), distinct: vi.fn(), save: vi.fn(), recordAudit: vi.fn(), last: null as Record<string, unknown> | null }))
const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/DataSource', () => {
  function DataSource(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data, { _id: 'ffffffffffffffffffffff09' })
    mocks.last = this
  }
  DataSource.prototype.set = vi.fn()
  DataSource.prototype.save = function () {
    return mocks.save(this)
  }
  Object.assign(DataSource, { findOne: (filter: unknown) => chain(mocks.findOne(filter)), distinct: mocks.distinct })
  return { DataSource }
})

import { ensureSource, getEntitySource, hasCapability } from '@/features/data-sources/services/data-source-service'

const COMPANY = 'aaaaaaaaaaaaaaaaaaaaaaaa'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findOne.mockReturnValue(null)
  mocks.distinct.mockResolvedValue([])
})

describe('fontes de dados da empresa', () => {
  it('fonte dona da entidade: só a ativa da própria empresa; sem fonte = cadastro manual (null)', async () => {
    mocks.findOne.mockReturnValue({ _id: 'f1', conector: 'api', nome: 'API de entrada' })
    expect(await getEntitySource(COMPANY, 'clientes')).toEqual({ id: 'f1', conector: 'api', nome: 'API de entrada', paineis: [] })
    expect(mocks.findOne).toHaveBeenCalledWith({ companyId: COMPANY, entidades: 'clientes', ativo: true })

    mocks.findOne.mockReturnValue(null)
    expect(await getEntitySource(COMPANY, 'ofertas')).toBeNull()
  })


  it('cria a fonte do conector só com as entidades que ainda não têm dona, e audita', async () => {
    mocks.distinct.mockResolvedValue(['clientes'])
    const source = await ensureSource(COMPANY, 'api', ['produtos', 'clientes'], { userId: 'u1', authId: 'k1' })
    expect(source).toEqual({ id: 'ffffffffffffffffffffff09', conector: 'api', nome: 'API de entrada' })
    expect(mocks.last).toMatchObject({ conector: 'api', nome: 'API de entrada', entidades: ['produtos'] })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: COMPANY, entidade: 'FonteDeDados', acao: 'CRIAR' }))
  })

  it('fonte do conector que já existe é reaproveitada (não cria outra)', async () => {
    mocks.findOne.mockReturnValue({ _id: 'f1', conector: 'api', nome: 'ERP' })
    expect((await ensureSource(COMPANY, 'api', ['clientes'])).id).toBe('f1')
    expect(mocks.save).not.toHaveBeenCalled()
  })


})
