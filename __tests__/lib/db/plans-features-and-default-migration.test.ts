import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../helpers/mongo-memory'

const mocks = vi.hoisted(() => ({
  markers: new Map<string, unknown>(),
  plansDoc: null as Record<string, unknown> | null,
  planUpdate: vi.fn(),
  companies: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  recordAudit: vi.fn(),
}))

vi.mock('mongoose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('mongoose')>()
  const db = {
    collection: (name: string) =>
      name === 'platform_plans'
        ? { findOne: async () => mocks.plansDoc }
        : {
            findOne: async ({ _id }: { _id: string }) => mocks.markers.get(_id) ?? null,
            updateOne: async ({ _id }: { _id: string }) => void mocks.markers.set(_id, { _id }),
          },
  }
  return { ...actual, default: { ...actual.default, connection: { db } } }
})
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/db/models/PlatformPlans', () => ({ PLATFORM_PLANS_ID: 'global', PlatformPlans: { updateOne: mocks.planUpdate } }))
vi.mock('@/lib/db/models/Company', () => ({ get Company() { return mocks.companies } }))

import { migratePlansToFeatures } from '@/lib/db/migrations/plans-features-and-default'

const now = new Date('2026-11-22T12:00:00Z')
const legacy = (id: string, nome: string, preco: number, beneficios: string[], over: Record<string, unknown> = {}) => ({ id, nome, publico: '', preco, periodo: 'mensal', beneficios, destaque: false, ativo: true, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.markers.clear()
  mocks.planUpdate.mockResolvedValue({ modifiedCount: 1 })
  mocks.plansDoc = {
    _id: 'global',
    version: 4,
    planos: [
      legacy('lua', 'Lua', 0, ['1 usuário incluído', 'Até 100 clientes cadastrados', 'CRM', 'Suporte por e-mail']),
      legacy('terra', 'Terra', 50, ['4 usuários incluídos e perfis de acesso', 'Agente Vendedor: até 5 conversas atendidas por mês', 'Vaga adicional: R$ 30 por usuário/mês']),
      legacy('saturno', 'Saturno', 100, ['Classificador'], { destaque: true }),
    ],
  }
  mocks.companies = memoryCollection([{ _id: 'c1' }, { _id: 'c2', plano: { escolhidoId: 'terra', cobranca: 'mensal', vigenteId: 'terra', desde: new Date('2026-01-01'), descontinuado: null } }])
})

describe('migração dos planos para features (ZC-12)', () => {
  it('converte os benefícios, tira os módulos, registra os não reconhecidos, gera o anual com 10% e marca o Lua como padrão', async () => {
    const result = await migratePlansToFeatures(now)
    expect(result).toMatchObject({ converted: true, companies: 1, removidos: ['Lua: Suporte por e-mail'] })
    const [filter, update] = mocks.planUpdate.mock.calls[0]! as [unknown, { $set: { planos: Array<Record<string, unknown>>; limiares: unknown }; $inc: unknown }]
    expect(filter).toEqual({ _id: 'global', version: 4 })
    expect(update.$inc).toEqual({ version: 1 })
    expect(update.$set.limiares).toEqual({ alerta: 80, critico: 95 })
    const [lua, terra, saturno] = update.$set.planos
    expect(lua).toMatchObject({ padrao: true, precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0, beneficios: [{ feature: 'usuarios', valor: 1 }, { feature: 'clientes', valor: 100 }].map((item) => expect.objectContaining(item)) })
    expect(terra).toMatchObject({ padrao: false, precoMensal: 50, precoAnualMensal: 45, precoAnualTotal: 540 })
    expect(terra!.beneficios).toEqual([
      { rotulo: '4 usuários incluídos e perfis de acesso', feature: 'usuarios', valor: 4 },
      { rotulo: 'Agente Vendedor: até 5 conversas atendidas por mês', feature: 'agente_conversas_mes', valor: 5 },
      { rotulo: 'Vaga adicional: R$ 30 por usuário/mês', feature: 'vaga_adicional', valor: 30 },
    ])
    expect(saturno).toMatchObject({ destaque: true, beneficios: [], precoAnualTotal: 1080 })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'PlanosPlataforma', userId: 'system-migration', depois: expect.objectContaining({ naoReconhecidos: ['Lua: Suporte por e-mail'] }) }))
  })

  it('empresas sem plano passam a seguir o padrão com o ciclo começando agora; quem já tem plano não muda', async () => {
    await migratePlansToFeatures(now)
    expect(mocks.companies.docs[0]!.plano).toEqual({ escolhidoId: null, cobranca: 'mensal', vigenteId: 'lua', desde: now, descontinuado: null })
    expect(mocks.companies.docs[1]!.plano).toMatchObject({ escolhidoId: 'terra' })
  })

  it('roda uma vez só (marcador)', async () => {
    await migratePlansToFeatures(now)
    mocks.planUpdate.mockClear()
    expect(await migratePlansToFeatures(now)).toMatchObject({ converted: false, companies: 0 })
    expect(mocks.planUpdate).not.toHaveBeenCalled()
  })
})
