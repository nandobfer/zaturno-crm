import { beforeEach, describe, expect, it, vi } from 'vitest'

const { db, found, auth } = vi.hoisted(() => ({
  db: { companies: [] as Array<{ _id: string; nome?: string }>, contacts: [] as Array<{ _id: string; nome?: string }>, people: new Map<string, string>() },
  found: (rows: () => unknown[]) => ({ find: () => ({ select: () => ({ lean: async () => rows() }) }) }),
  auth: { current: null as unknown },
}))

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Company', () => ({ Company: found(() => db.companies) }))
vi.mock('@/lib/db/models/Contact', () => ({ Contact: found(() => db.contacts) }))
vi.mock('@/features/users/services/user-display-names', () => ({ userDisplayNames: async () => db.people }))
vi.mock('@/features/engramind/server/bootstrap', () => ({ assistantDisplayName: async () => 'Assistente', engramindBootstrapSteps: () => [], engramindStateStore: {} }))
vi.mock('@/lib/auth/server', () => ({ getAuthContext: async () => auth.current }))
vi.mock('@/lib/integrations/runtime', () => ({}))

import type { EngramindClient } from '@engramind/client/server'
import { appUniverseLabels, handleAppUniverseProxy } from '@nandobfer/integracoes/engramind/server'
import { canReadAppUniverse, classifyChannels } from '@/features/engramind/server/app-universe'
import { GLOBAL_CHANNEL, companyChannel, contactChannel, assistantUserChannel } from '@/features/engramind/constants'
import { startEngramindModule } from '../../helpers/engramind-env'

/**
 * Aba "Memórias" do Engramind (ZC-71): o proxy só leitura e a lista dos canais são do módulo
 * `@nandobfer/integracoes/engramind`; aqui, as injeções do CRM — quem lê a rede do app e os nomes legíveis.
 */

const can = (keys: string[], companyAccess: 'all' | 'linked' = 'all') => ({ companyAccess, can: (key: string) => keys.includes(key) }) as never
const READER = can(['integrations.engramind.view', 'integrations.ai.view'])
const COMPANY = 'a'.repeat(24)
const CONTACT = 'b'.repeat(24)
const USER = 'c'.repeat(24)
const context = (path: string, method = 'GET') => ({ request: new Request(`http://crm/api/integrations/engramind/universo${path}`, { method }), actor: { id: 'u1' } })

beforeEach(async () => {
  auth.current = READER
  await startEngramindModule()
})

describe('quem lê a rede do app', () => {
  it('só lê quem vê o Engramind e a IA e alcança todas as empresas', () => {
    expect(canReadAppUniverse(READER)).toBe(true)
    expect(canReadAppUniverse(can(['integrations.engramind.view', 'integrations.ai.view'], 'linked'))).toBe(false)
    expect(canReadAppUniverse(can(['integrations.engramind.view']))).toBe(false)
  })

  it('perfil vinculado a empresas: 403 com o motivo do CRM, sem chamar o Engramind', async () => {
    auth.current = can(['integrations.engramind.view', 'integrations.ai.view'], 'linked')
    const client = vi.fn()
    const res = await handleAppUniverseProxy(context('/channels'), { client })
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.code).toBe('ENGRAMIND_MEMORIES_FORBIDDEN')
    expect(body.error).toContain('acesso a todas as empresas')
    expect(client).not.toHaveBeenCalled()
  })

  it('quem pode ler: a leitura passa ao Engramind', async () => {
    const call = vi.fn(async () => ({ channels: [{ slug: GLOBAL_CHANNEL }], next_cursor: null }))
    const res = await handleAppUniverseProxy(context('/channels'), { client: async () => ({ call }) as unknown as EngramindClient })
    expect(res.status).toBe(200)
    expect(call).toHaveBeenCalled()
  })

  it('classifica os canais pelo slug (os nomes vêm do banco)', () => {
    const kinds = classifyChannels([GLOBAL_CHANNEL, companyChannel(COMPANY), contactChannel(COMPANY, CONTACT), assistantUserChannel(USER), 'outro/qualquer'])
    expect(kinds.salesGlobal).toBe(true)
    expect([...kinds.companies]).toEqual([COMPANY])
    expect(kinds.contacts).toEqual([{ companyId: COMPANY, id: CONTACT }])
    expect([...kinds.assistantUsers]).toEqual([USER])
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

  it('canal que o CRM não reconhece continua na rede, com rótulo textual e sem o slug', async () => {
    db.companies = [{ _id: COMPANY, nome: 'Acme Ltda' }]
    const other = `zaturno/outro-agente/${COMPANY}/notas`
    const labels = await appUniverseLabels({ client: client([[companyChannel(COMPANY), other, 'novo/padrao']]) })
    expect(Object.keys(labels).sort()).toEqual([companyChannel(COMPANY), other, 'novo/padrao'].sort())
    expect(labels[other]).toEqual({ prefix: '', title: 'Outro canal', hint: expect.stringContaining('token do app') })
    expect(labels['novo/padrao']?.title).toBe('Outro canal')
    expect(labels[companyChannel(COMPANY)]?.title).toBe('Acme Ltda')
    expect(JSON.stringify(labels[other])).not.toContain(COMPANY)
  })

  it('token do app recusado pelo Engramind: a falha propaga (nunca vira rede vazia)', async () => {
    const refused = { channels: { list: vi.fn(async () => { throw Object.assign(new Error('token inválido'), { status: 401 }) }) } } as unknown as EngramindClient
    await expect(appUniverseLabels({ client: refused })).rejects.toThrow('token inválido')
  })

  it('sem token do app, não há rótulos', async () => {
    expect(await appUniverseLabels({ client: null })).toEqual({})
  })
})
