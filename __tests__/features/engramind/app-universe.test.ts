import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { appUniverseAccessOf } from '@/features/engramind/display/app-universe'
import { canReadAppUniverse, classifyChannels, handleAppUniverseProxy } from '@/features/engramind/server/app-universe'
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
    const res = await handleAppUniverseProxy(new Request('http://crm/api/integrations/engramind/universo/v1/channels'), can(['integrations.engramind.view'], 'linked'), { client })
    expect(res.status).toBe(403)
    expect((await res.json()).code).toBe('ENGRAMIND_MEMORIES_FORBIDDEN')
    expect(client).not.toHaveBeenCalled()
  })

  it('escrita é recusada (ENGRAMIND_READ_ONLY) sem chamar o Engramind', async () => {
    const client = vi.fn()
    const res = await handleAppUniverseProxy(new Request('http://crm/api/integrations/engramind/universo/v1/memories', { method: 'POST', body: '{}' }), READER, { client })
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
