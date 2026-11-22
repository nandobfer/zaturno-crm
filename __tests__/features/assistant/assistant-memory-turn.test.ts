import { beforeEach, describe, expect, it, vi } from 'vitest'

const U1 = '111111111111111111111111'
const U2 = '222222222222222222222222'
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb'

const mocks = vi.hoisted(() => ({
  search: [] as Array<Record<string, unknown>>,
  active: [] as Array<Record<string, unknown>>,
  created: [] as Array<{ channel: string; text: string }>,
  archived: [] as string[],
  queued: [] as Array<Record<string, unknown>>,
  unavailable: false,
  listCalls: [] as string[][],
}))

class Unavailable extends Error {}

vi.mock('@/lib/audit/record', () => ({ recordAudit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn(), integrationChannel: (id: string) => id }))
vi.mock('@/features/engramind/server/memory-context', () => ({ getMemoryContext: vi.fn() }))
vi.mock('@/features/engramind/server/pending-writes', () => ({ enqueuePendingWrite: async (input: Record<string, unknown>) => void mocks.queued.push(input) }))
vi.mock('@/features/engramind/server/errors', () => ({ isEngramindUnavailable: (error: unknown) => error instanceof Unavailable, toMemoryDomainError: (error: unknown) => error }))
vi.mock('@/features/engramind/server/memories', () => ({
  agentClient: async () => {
    if (mocks.unavailable) throw new Unavailable('fora do ar')
    return { call: async () => ({ memories: mocks.search }) }
  },
  listChannelMemories: async (channels: string[], _companyId: null, options: { validate?: (channels: string[]) => string[] }) => {
    mocks.listCalls.push(options.validate ? options.validate(channels) : channels)
    return mocks.active
  },
  getChannelMemory: async (id: string, channels: string[]) => {
    const memory = mocks.search.find((item) => item.id === id)
    return memory && channels.includes(memory.channel as string) ? memory : null
  },
  createChannelMemory: async (channel: string, input: { text: string }) => {
    mocks.created.push({ channel, text: input.text })
    return { id: 'm_novo', channel, text: input.text }
  },
  archiveChannelMemory: async (id: string) => void mocks.archived.push(id),
  authorNames: vi.fn(),
  deleteChannelMemory: vi.fn(),
  toMemoryDto: vi.fn(),
  updateChannelMemory: vi.fn(),
  userOrigin: (userId: string) => ({ source: 'usuario', label: userId }),
}))

import { readTurnMemory, rememberAboutUser, searchTurnMemories } from '@/features/assistant/server/memory'
import { assistantCompanyChannel, assistantUserChannel, ASSISTANT_GLOBAL_CHANNEL } from '@/features/engramind/constants'

const turn = { userId: U1, companyId: A, displayName: 'Agente Titania', sessionId: 's1' }

beforeEach(() => {
  mocks.search = []
  mocks.active = []
  mocks.created = []
  mocks.archived = []
  mocks.queued = []
  mocks.unavailable = false
  mocks.listCalls = []
})

describe('memórias no turno do assistente (isolamento)', () => {
  it('a busca só devolve memórias do global, da pessoa e da empresa aberta', async () => {
    mocks.search = [
      { id: 'm1', channel: ASSISTANT_GLOBAL_CHANNEL, text: 'global', title: 'g' },
      { id: 'm2', channel: assistantUserChannel(U1), text: 'minha', title: 'u' },
      { id: 'm3', channel: assistantCompanyChannel(A), text: 'empresa A', title: 'a' },
      { id: 'm4', channel: assistantUserChannel(U2), text: 'de outra pessoa', title: 'x' },
      { id: 'm5', channel: assistantCompanyChannel(B), text: 'de outra empresa', title: 'y' },
    ]
    const texts = (await searchTurnMemories(turn, 'qualquer')).map((item) => item.texto)
    expect(texts).toEqual(['global', 'minha', 'empresa A'])
  })

  it('ler pelo id: memória de outra pessoa ou empresa = não encontrada', async () => {
    mocks.search = [{ id: 'm4', channel: assistantUserChannel(U2), text: 'de outra pessoa' }, { id: 'm2', channel: assistantUserChannel(U1), text: 'minha' }]
    expect(await readTurnMemory(turn, 'm4')).toBeNull()
    expect(await readTurnMemory(turn, 'm2')).toEqual({ id: 'm2', texto: 'minha' })
  })

  it('lembrar grava SÓ no canal da pessoa', async () => {
    expect(await rememberAboutUser(turn, 'Prefere respostas curtas.')).toEqual({ status: 'saved' })
    expect(mocks.created).toEqual([{ channel: assistantUserChannel(U1), text: 'Prefere respostas curtas.' }])
    expect(mocks.listCalls).toEqual([[assistantUserChannel(U1)]])
  })

  it('com 20 ativas, arquiva a menos recente antes de gravar', async () => {
    mocks.active = Array.from({ length: 20 }, (_, index) => ({ id: `m${index}`, updated_at: `2026-01-${String(index + 1).padStart(2, '0')}` }))
    await rememberAboutUser(turn, 'Nova preferência.')
    expect(mocks.archived).toEqual(['m0'])
  })

  it('Engramind fora do ar: a gravação vai para a fila de pendências do canal da pessoa', async () => {
    mocks.unavailable = true
    expect(await rememberAboutUser(turn, 'Gosta de tabelas.')).toEqual({ status: 'queued' })
    expect(mocks.queued[0]).toMatchObject({ channel: assistantUserChannel(U1), op: 'upsert' })
  })
})
