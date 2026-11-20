import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkNewMemory } from '@/features/clients/utils/memories'

const mocks = vi.hoisted(() => ({
  memory: { find: vi.fn(), findOne: vi.fn(), updateOne: vi.fn() },
  findScopedClient: vi.fn(),
  recordAudit: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, sort: () => query, limit: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/clients/services/client-access', () => ({ findScopedClient: mocks.findScopedClient }))
vi.mock('@/lib/db/models/ClientMemory', () => ({
  ClientMemory: {
    find: (...args: unknown[]) => chain(mocks.memory.find(...args)),
    findOne: (...args: unknown[]) => chain(mocks.memory.findOne(...args)),
    updateOne: mocks.memory.updateOne,
  },
}))

import { archiveMemory, restoreMemory } from '@/features/clients/services/memory-service'
import { companyCtx } from '../../helpers/auth'

const texto = (n: number) => `Memória número ${n} do cliente`

describe('regras das memórias (FR-030)', () => {
  it('aceita de 10 a 160 caracteres', () => {
    expect(checkNewMemory('curta', [])).toBe('tamanho')
    expect(checkNewMemory('x'.repeat(161), [])).toBe('tamanho')
    expect(checkNewMemory('Prefere contato à tarde', [])).toBeNull()
  })

  it('no máximo 8 ativas', () => {
    const ativas = Array.from({ length: 8 }, (_, i) => texto(i))
    expect(checkNewMemory('Uma nona memória nova', ativas)).toBe('limite')
    expect(checkNewMemory('Uma oitava memória nova', ativas.slice(0, 7))).toBeNull()
  })

  it('não aceita duplicata normalizada (acento, caixa, espaços e pontuação final)', () => {
    expect(checkNewMemory('  PREFERE contato a tarde. ', ['Prefere contato à tarde'])).toBe('duplicada')
  })
})

describe('arquivar e restaurar', () => {
  const ctx = companyCtx(['vendedor'])
  const client = { _id: 'cl1' }
  const archived = { _id: '5f0000000000000000000001', texto: 'Compra a cada trimestre', ativa: false }

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findScopedClient.mockResolvedValue(client)
    mocks.memory.find.mockReturnValue([])
  })

  it('remover arquiva (não apaga) e audita', async () => {
    mocks.memory.findOne.mockReturnValue({ ...archived, ativa: true })
    await archiveMemory(ctx, 'cl1', archived._id)
    expect(mocks.memory.updateOne).toHaveBeenCalledWith(
      { _id: archived._id },
      expect.objectContaining({ $set: expect.objectContaining({ ativa: false }) }),
    )
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ acao: 'EXCLUIR', companyId: ctx.companyId }))
  })

  it('restaurar desfaz o arquivamento', async () => {
    mocks.memory.findOne.mockReturnValue(archived)
    await restoreMemory(ctx, 'cl1', archived._id)
    expect(mocks.memory.updateOne).toHaveBeenCalledWith(
      { _id: archived._id },
      expect.objectContaining({ $set: { ativa: true, arquivadaEm: null } }),
    )
  })

  it('restaurar respeita o limite de 8 ativas', async () => {
    mocks.memory.findOne.mockReturnValue(archived)
    mocks.memory.find.mockReturnValue(Array.from({ length: 8 }, (_, i) => ({ texto: texto(i) })))
    await expect(restoreMemory(ctx, 'cl1', archived._id)).rejects.toMatchObject({ status: 409 })
    expect(mocks.memory.updateOne).not.toHaveBeenCalled()
  })
})
