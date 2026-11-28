import { describe, expect, it, vi } from 'vitest'

const { db, found } = vi.hoisted(() => ({
  db: { companies: [] as Array<{ _id: string; nome?: string }>, contacts: [] as Array<{ _id: string; nome?: string }>, people: new Map<string, string>() },
  found: (rows: () => unknown[]) => ({ find: () => ({ select: () => ({ lean: async () => rows() }) }) }),
}))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ Company: found(() => db.companies) }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: found(() => db.contacts) }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => db.people }))
vi.mock('@/features/engramind/server/bootstrap', () => ({ assistantDisplayName: async () => 'Assistente' }))

import { EngramindError, type EngramindClient } from '@engramind/client/server'
import { appUniverseAccessOf } from '@/features/engramind/display/app-universe'
import { appUniverseLabels, canReadAppUniverse, classifyChannels, handleAppUniverseProxy } from '@/features/engramind/server/app-universe'
import { GLOBAL_CHANNEL, companyChannel, contactChannel, assistantUserChannel } from '@/features/engramind/constants'

/** Aba "Memórias" do Engramind (ZC-71): rede do app inteiro, só leitura. */

const can = (keys: string[], companyAccess: 'all' | 'linked' = 'all') => ({ companyAccess, can: (key: string) => keys.includes(key) }) as never
const READER = can(['integrations.engramind.view', 'integrations.ai.view'])
const COMPANY = 'a'.repeat(24)
const CONTACT = 'b'.repeat(24)
const USER = 'c'.repeat(24)

describe('rede de memórias do app', () => {
  it('só lê quem vê o Engramind e a IA e alcança todas as empresas', () => {
    expect(canReadAppUniverse(READER)).toBe(true)
    expect(canReadAppUniverse(can(['integrations.engramind.view', 'integrations.ai.view'], 'linked'))).toBe(false)
    expect(canReadAppUniverse(can(['integrations.engramind.view']))).toBe(false)
  })

  it('sem acesso: 403 com o motivo, sem chamar o Engramind', async () => {
    const client = vi.fn()
    const res = await handleAppUniverseProxy(new Request('http://crm/api/integrations/engramind/universo/channels'), can(['integrations.engramind.view'], 'linked'), { client })
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('ENGRAMIND_MEMORIES_FORBIDDEN')
    expect(client).not.toHaveBeenCalled()
  })

  it('escrita é recusada (ENGRAMIND_READ_ONLY) sem chamar o Engramind', async () => {
    const client = vi.fn()
    const res = await handleAppUniverseProxy(new Request('http://crm/api/integrations/engramind/universo/memories', { method: 'POST', body: '{}' }), READER, { client })
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('ENGRAMIND_READ_ONLY')
    expect(client).not.toHaveBeenCalled()
  })

  it('a lista de leitura libera só consultas', () => {
    expect(appUniverseAccessOf('list_memories')).toBe('view')
    expect(appUniverseAccessOf('create_memory')).toBe('blocked')
    expect(appUniverseAccessOf(null)).toBe('blocked')
  })

  it('classifica os canais pelo slug (os nomes vêm do banco)', () => {
    const kinds = classifyChannels([GLOBAL_CHANNEL, companyChannel(COMPANY), contactChannel(COMPANY, CONTACT), assistantUserChannel(USER), 'outro/qualquer'])
    expect(kinds.salesGlobal).toBe(true)
    expect([...kinds.companies]).toEqual([COMPANY])
    expect(kinds.contacts).toEqual([{ companyId: COMPANY, id: CONTACT }])
    expect([...kinds.assistantUsers]).toEqual([USER])
  })
})

describe('proxy da rede do app com o Engramind respondendo', () => {
  const listChannels = new Request('http://crm/api/integrations/engramind/universo/channels')

  it('token válido: a leitura passa ao Engramind e volta a lista', async () => {
    const call = vi.fn(async () => ({ channels: [{ slug: GLOBAL_CHANNEL }], next_cursor: null }))
    const res = await handleAppUniverseProxy(listChannels, READER, { client: async () => ({ call }) as unknown as EngramindClient })
    expect(res.status).toBe(200)
    expect((await res.json()).data.channels).toEqual([{ slug: GLOBAL_CHANNEL }])
    expect(call).toHaveBeenCalledWith('GET', expect.stringContaining('channels'), expect.anything())
  })

  it('token inválido: a recusa do Engramind (401) volta com o código, para a tela mostrar o erro', async () => {
    const call = vi.fn(async () => {
      throw new EngramindError(401, 'Token inválido.', 'ENGRAMIND_UNAUTHORIZED')
    })
    const res = await handleAppUniverseProxy(listChannels, READER, { client: async () => ({ call }) as unknown as EngramindClient })
    expect(res.status).toBe(401)
    expect((await res.json()).code).toBe('ENGRAMIND_UNAUTHORIZED')
  })

  it('sem token do app: "não configurado", sem chamar o Engramind', async () => {
    const res = await handleAppUniverseProxy(listChannels, READER, { client: async () => null })
    expect(res.ok).toBe(false)
    expect((await res.json()).success).toBe(false)
  })
})

describe('rótulos legíveis da rede do app', () => {
  const client = (pages: string[][]) => {
    let page = 0
    return {
      channels: {
        list: vi.fn(async () => {
          const slugs = pages[page] ?? []
          page += 1
          return { channels: slugs.map((slug) => ({ slug })), next_cursor: page < pages.length ? `c${page}` : null }
        }),
      },
    } as unknown as EngramindClient
  }

  it('nomes de empresa, contato e pessoa vêm do banco; nenhum rótulo mostra o id técnico', async () => {
    db.companies = [{ _id: COMPANY, nome: 'Acme Ltda' }]
    db.contacts = [{ _id: CONTACT, nome: 'Bia Souza' }]
    db.people = new Map([[USER, 'Carla Dias']])
    const labels = await appUniverseLabels({ client: client([[GLOBAL_CHANNEL, companyChannel(COMPANY)], [contactChannel(COMPANY, CONTACT), assistantUserChannel(USER)]]) })
    expect(labels[companyChannel(COMPANY)]?.title).toBe('Acme Ltda')
    expect(labels[contactChannel(COMPANY, CONTACT)]?.title).toBe('Bia Souza')
    expect(labels[assistantUserChannel(USER)]?.title).toBe('Carla Dias')
    expect(labels[GLOBAL_CHANNEL]?.title).toBe('Global')
    const shown = JSON.stringify(Object.values(labels))
    for (const id of [COMPANY, CONTACT, USER]) expect(shown).not.toContain(id)
  })

  it('canal sem nome no banco usa o rótulo textual, nunca o slug', async () => {
    db.companies = []
    db.contacts = []
    db.people = new Map()
    const labels = await appUniverseLabels({ client: client([[companyChannel(COMPANY), contactChannel(COMPANY, CONTACT)]]) })
    expect(labels[companyChannel(COMPANY)]?.title).toBe('Empresa sem nome')
    expect(labels[contactChannel(COMPANY, CONTACT)]?.title).toBe('Contato sem nome')
    expect(JSON.stringify(Object.values(labels))).not.toContain(COMPANY)
  })

  it('sem token do app, não há rótulos', async () => {
    expect(await appUniverseLabels({ client: null })).toEqual({})
  })
})
