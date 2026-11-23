import { describe, expect, it, vi } from 'vitest'
import { memoryCollection } from '../../helpers/mongo-memory'

// Ids em texto: a coleção em memória clona com `structuredClone`, que tira o protótipo do ObjectId.
const USER = 'cccccccccccccccccccccccc'
const ACTIVE = 'aaaaaaaaaaaaaaaaaaaaaaa1'
const INACTIVE = 'aaaaaaaaaaaaaaaaaaaaaaa2'
const row = (id: string, extra: Record<string, unknown>) => ({ _id: id, userId: USER, title: id, summary: '', titleSource: 'manual', status: 'idle', archived: false, messageCount: 0, lastMessageAt: new Date(), createdAt: new Date(), ...extra })

const mocks = vi.hoisted(() => ({ sessions: null as unknown, guides: null as unknown }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Assistant', () => ({ get AssistantSession() { return mocks.sessions }, AssistantMessage: {} }))
vi.mock('@/lib/db/models/Guide', () => ({ get Guide() { return mocks.guides } }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))

import { listSessions } from '@/features/assistant/server/sessions'

describe('lista de conversas do assistente com sessões de guia (ZC-24)', () => {
  it('sessão de guia inativo ou arquivado some; a do guia ativo aparece com a tela do guia', async () => {
    mocks.sessions = memoryCollection([
      row('dddddddddddddddddddddd01', { tipo: 'conversa' }),
      row('dddddddddddddddddddddd02', { tipo: 'guia', guiaId: ACTIVE }),
      row('dddddddddddddddddddddd03', { tipo: 'guia', guiaId: INACTIVE }),
      row('dddddddddddddddddddddd04', {}),
    ])
    mocks.guides = memoryCollection([
      { _id: ACTIVE, rota: '/{empresa}/dashboard', ativo: true, arquivado: false },
      { _id: INACTIVE, rota: '/{empresa}/empresa', ativo: false, arquivado: false },
    ])
    const list = await listSessions(USER)
    expect(list.map((item) => [item.title, item.tipo, item.guia?.rota ?? null])).toEqual([
      ['dddddddddddddddddddddd01', 'conversa', null],
      ['dddddddddddddddddddddd02', 'guia', '/{empresa}/dashboard'],
      ['dddddddddddddddddddddd04', 'conversa', null],
    ])
  })
})
