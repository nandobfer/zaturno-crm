import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { makeRoleRow, makeUser } from '../../helpers/auth'

/**
 * Ferramentas `landing_*` (ZC-58) pelo executor REAL do MCP e do assistente, até a rota e o serviço: metadados fixos,
 * publicação destrutiva (sem `confirmar` não grava), auditoria com a origem e 403 sem `integrations.landing.edit`.
 */

const mocks = vi.hoisted(() => ({
  auth: null as unknown,
  versions: [] as Array<{ versao: number; conteudo: unknown; notas: string; publicadoPor: string; publicadoEm: Date }>,
  audits: [] as Array<{ acao: string; origem: unknown }>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/LandingVersion', () => {
  const sorted = () => [...mocks.versions].sort((a, b) => b.versao - a.versao)
  return {
    LandingVersion: {
      findOne: (filter: { versao: number }) => ({ lean: async () => mocks.versions.find((item) => item.versao === filter.versao) ?? null }),
      find: () => ({ sort: () => ({ limit: (n: number) => ({ lean: async () => sorted().slice(0, n) }) }) }),
      create: async (doc: (typeof mocks.versions)[number]) => void mocks.versions.push(doc),
    },
  }
})
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/lib/auth/server', async (importOriginal) => ({ ...(await importOriginal<object>()), getAuthContext: async () => mocks.auth }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: async () => undefined }))
vi.mock('@/lib/audit/record', async () => {
  const store = await import('@/lib/auth/token-principal-store')
  return { recordAudit: async (input: { acao: string }) => void mocks.audits.push({ acao: input.acao, origem: store.currentAuditOrigin() }) }
})
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn(async () => undefined) }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }), logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }))
// ZC-76: as rotas são do módulo da biblioteca, servidas pela central (`/api/integrations/[[...path]]`).
vi.mock('@/lib/auth/company-setup', () => ({ assertCompanySetupDone: vi.fn() }))
vi.mock('@/lib/pusher/server', () => ({ pusher: { trigger: vi.fn() }, isPusherServerConfigured: () => false }))
vi.mock('@nandobfer/integracoes/mongoose', async () => {
  const { memoryPersistence } = await import('@nandobfer/integracoes/testing')
  return { mongoosePersistence: () => memoryPersistence() }
})

import { executeTool } from '@/features/mcp/server/tool-executor'
import { MCP_TOOLS } from '@/features/mcp/tools'
import { toolJsonSchema } from '@/features/mcp/tool-json-schema'
import { DEFAULT_LANDING_CONTENT as content } from '@/features/landing/content'

const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!
const editor = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('lp', { permissoes: ['integrations.landing.view', 'integrations.landing.edit'] })] }))
const reader = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('leitor', { permissoes: ['integrations.landing.view'] })] }))
const mcp = { authId: 'auth-1', userId: 'u1', tokenId: 't1', prefixo: 'zt_abc' }

async function call(name: string, args: Record<string, unknown>) {
  const auth = mocks.auth as ReturnType<typeof editor>
  const outcome = await runWithTokenPrincipal({ ...mcp, ferramenta: name }, () => executeTool(tool(name), args, auth))
  return { ...outcome, data: outcome.ok ? JSON.parse((outcome.result.content[0] as { text: string }).text) : null }
}

const changed = () => ({ ...content, agentes: { ...content.agentes, atendente: { ...content.agentes.atendente, convite: { ...content.agentes.atendente.convite, titulo: 'Fale com o agente' } } } })

beforeEach(() => {
  mocks.versions = []
  mocks.audits = []
  mocks.auth = editor()
})

describe('ferramentas landing_* (ZC-58)', () => {
  it('metadados: domínio landing, leitura e publicação destrutiva com as permissões da rota', () => {
    expect(['landing_conteudo_ler', 'landing_publicar'].map((name) => {
      const item = tool(name)
      return { name, dominio: item.dominio, risco: item.risco, permissoes: item.permissoes, kind: item.kind, path: item.kind === 'route' ? item.path : null }
    })).toEqual([
      { name: 'landing_conteudo_ler', dominio: 'landing', risco: 'read', permissoes: ['integrations.landing.view'], kind: 'route', path: '/integrations/landing/versions' },
      { name: 'landing_publicar', dominio: 'landing', risco: 'destructive', permissoes: ['integrations.landing.edit'], kind: 'route', path: '/integrations/landing/versions' },
    ])
  })

  it('publicar exige o bloco agentes inteiro: obrigatório no JSON Schema, sem o texto de fábrica como default, e recusado se faltar', async () => {
    const schema = toolJsonSchema(tool('landing_publicar').input) as { properties: { conteudo: { required: string[]; properties: { agentes: { required: string[] } } } } }
    expect(schema.properties.conteudo.required).toContain('agentes')
    expect(schema.properties.conteudo.properties.agentes.required).toEqual(['menu', 'atendente', 'classificador', 'assistente', 'garimpeiro'])
    const text = JSON.stringify(schema)
    expect(text).not.toContain(content.agentes.atendente.inicio.subtitulo)
    expect(JSON.stringify(schema.properties.conteudo)).not.toContain('"default"')
    const { agentes: _agentes, ...legacy } = changed()
    const missing = await call('landing_publicar', { conteudo: legacy, notas: '', confirmar: true })
    expect(missing.ok).toBe(false)
    const { garimpeiro: _garimpeiro, ...partial } = content.agentes
    expect((await call('landing_publicar', { conteudo: { ...content, agentes: partial }, notas: '', confirmar: true })).ok).toBe(false)
    expect(mocks.versions).toHaveLength(0)
  })

  it('ZC-61: publicar exige o bloco destaqueAgentes (sem default); a leitura de uma versão antiga o devolve completo', async () => {
    const schema = toolJsonSchema(tool('landing_publicar').input) as { properties: { conteudo: { required: string[]; properties: { destaqueAgentes: { required: string[] } } } } }
    expect(schema.properties.conteudo.required).toContain('destaqueAgentes')
    expect(schema.properties.conteudo.properties.destaqueAgentes.required).toEqual(['ativo', 'efeito', 'intensidade', 'cor', 'ritmo', 'atrasoSegundos', 'repeticao', 'pulsos', 'aposAbrir', 'celular'])
    const { destaqueAgentes: _destaque, ...legacy } = changed()
    expect((await call('landing_publicar', { conteudo: legacy, notas: '', confirmar: true })).ok).toBe(false)
    expect(mocks.versions).toHaveLength(0)
    mocks.versions.push({ versao: 23, conteudo: legacy, notas: '', publicadoPor: 'u1', publicadoEm: new Date('2026-11-20T12:00:00Z') })
    const read = await call('landing_conteudo_ler', {})
    expect(read.data.vigente.conteudo.destaqueAgentes).toEqual(content.destaqueAgentes)
    const off = { ...legacy, destaqueAgentes: { ...content.destaqueAgentes, ativo: false } }
    expect(await call('landing_publicar', { conteudo: off, notas: '', confirmar: true })).toMatchObject({ ok: true, data: { versao: 24 } })
  })

  it('publicar sem confirmar não grava; confirmado, publica pela rota real com a origem mcp e a leitura devolve a vigente', async () => {
    const blocked = await call('landing_publicar', { conteudo: changed(), notas: '' })
    expect(blocked.ok).toBe(false)
    expect(mocks.versions).toHaveLength(0)
    const done = await call('landing_publicar', { conteudo: changed(), notas: 'agente', confirmar: true })
    expect(done).toMatchObject({ ok: true, data: { versao: 1 } })
    expect(mocks.audits.find((audit) => audit.acao === 'PUBLICAR')?.origem).toMatchObject({ canal: 'mcp', ferramenta: 'landing_publicar' })
    const read = await call('landing_conteudo_ler', {})
    expect(read.data.vigente.conteudo.agentes.atendente.convite.titulo).toBe('Fale com o agente')
    const again = await call('landing_publicar', { conteudo: changed(), notas: '', confirmar: true })
    expect(again).toMatchObject({ ok: false, status: 400, code: 'LANDING_UNCHANGED' })
  })

  it('só com integrations.landing.view: leitura liberada, publicação 403', async () => {
    mocks.auth = reader()
    expect((await call('landing_conteudo_ler', {})).ok).toBe(true)
    expect(await call('landing_publicar', { conteudo: changed(), notas: '', confirmar: true })).toMatchObject({ ok: false, status: 403 })
    expect(mocks.versions).toHaveLength(0)
  })
})
