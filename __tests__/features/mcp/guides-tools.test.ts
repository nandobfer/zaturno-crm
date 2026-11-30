import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { currentAuditOrigin, runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { fakeGuideModels } from '../../helpers/guide-models'
import { makeRoleRow, makeUser } from '../../helpers/auth'

/**
 * Ferramentas `guias_*` (ZC-24) pelo executor REAL do MCP e do assistente, até a rota e o serviço: a auditoria leva a
 * origem (MCP ou assistente) e quem não tem `integrations.guides.edit` recebe FORBIDDEN.
 */

const mocks = vi.hoisted(() => ({
  models: null as unknown as ReturnType<typeof import('../../helpers/guide-models').fakeGuideModels>,
  auth: null as unknown,
  audits: [] as Array<{ acao: string; origem: unknown }>,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Guide', () => ({
  get Guide() { return mocks.models.Guide },
  get GuideVersion() { return mocks.models.GuideVersion },
  get GuideView() { return mocks.models.GuideView },
}))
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

const tool = (name: string) => MCP_TOOLS.find((item) => item.name === name)!
const editor = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('guias', { permissoes: ['integrations.guides.view', 'integrations.guides.edit'] })] }))
const reader = () => buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('leitor', { permissoes: ['integrations.guides.view'] })] }))
const content = (texto: string, alvo = 'dashboard.filtros') => ({ titulo: 'Conhecendo a tela', passos: [{ id: 'p1', titulo: 'Passo', texto, alvos: [alvo], pularSemAlvo: false, acoes: [] }] })
const mcp = { authId: 'auth-1', userId: 'u1', tokenId: 't1', prefixo: 'zt_abc' }
const assistant = { canal: 'assistente' as const, authId: 'auth-1', userId: 'u1', sessaoId: 's1' }

async function call(name: string, args: Record<string, unknown>, principal: Parameters<typeof runWithTokenPrincipal>[0] = mcp) {
  const auth = mocks.auth as ReturnType<typeof editor>
  const outcome = await runWithTokenPrincipal({ ...principal!, ferramenta: name }, () => executeTool(tool(name), args, auth))
  return { ...outcome, data: outcome.ok ? JSON.parse((outcome.result.content[0] as { text: string }).text) : null }
}

beforeEach(() => {
  mocks.models = fakeGuideModels()
  mocks.audits = []
  mocks.auth = editor()
})

describe('ferramentas guias_* (ZC-24)', () => {
  it('criar, editar o rascunho e publicar pelo MCP: auditoria com a origem mcp', async () => {
    const created = await call('guias_criar', { rota: '/{empresa}/dashboard', titulo: 'Dashboard' })
    expect(created.ok).toBe(true)
    const id = created.data.id as string
    const saved = await call('guias_editar_rascunho', { id, rev: created.data.rev, conteudo: content('Escolha o período') })
    expect(saved.ok).toBe(true)
    const published = await call('guias_publicar', { id, rev: saved.data.rev, notas: '', reexibir: false })
    expect(published).toMatchObject({ ok: true, data: { versao: 1 } })
    expect(mocks.audits.find((audit) => audit.acao === 'PUBLICAR')?.origem).toMatchObject({ canal: 'mcp', tokenId: 't1', ferramenta: 'guias_publicar' })
    expect(currentAuditOrigin()).toBeNull()
  })

  it('publicar pelo assistente grava a origem assistente; conteúdo igual volta 400 sem publicar', async () => {
    const created = await call('guias_criar', { rota: '/{empresa}/empresa', titulo: 'Empresa' }, assistant)
    const id = created.data.id as string
    const first = await call('guias_publicar', { id, rev: created.data.rev, notas: '', reexibir: false, conteudo: content('a', 'empresa.abas') }, assistant)
    expect(first.ok, JSON.stringify(first.result)).toBe(true)
    expect(mocks.audits.find((audit) => audit.acao === 'PUBLICAR')?.origem).toMatchObject({ canal: 'assistente', sessaoId: 's1' })
    const again = await call('guias_publicar', { id, rev: first.data.rev, notas: '', reexibir: false, conteudo: content('a', 'empresa.abas') }, assistant)
    expect(again).toMatchObject({ ok: false, status: 400, code: 'GUIDE_UNCHANGED' })
  })

  it('sem integrations.guides.edit: leitura liberada, escrita FORBIDDEN', async () => {
    mocks.auth = reader()
    expect((await call('guias_listar', {})).ok).toBe(true)
    expect((await call('guias_rotas_listar', {})).data.some((route: { padrao: string }) => route.padrao === '/{empresa}/dashboard')).toBe(true)
    const denied = await call('guias_criar', { rota: '/{empresa}/dashboard', titulo: 'Dashboard' })
    expect(denied).toMatchObject({ ok: false, status: 403 })
    // A listagem semeia os guias de fábrica; nenhum guia novo foi criado.
    expect(mocks.models.Guide.docs.filter((doc) => !doc.fabrica)).toHaveLength(0)
  })

  it('arquivar é destrutiva: sem confirmar não executa', async () => {
    const created = await call('guias_criar', { rota: '/{empresa}/dashboard', titulo: 'Dashboard' })
    const blocked = await call('guias_arquivar', { id: created.data.id, rev: created.data.rev })
    expect(blocked.ok).toBe(false)
    expect(mocks.models.Guide.docs[0]?.arquivado).toBe(false)
    const done = await call('guias_arquivar', { id: created.data.id, rev: created.data.rev, confirmar: true })
    expect(done.ok).toBe(true)
    expect(mocks.models.Guide.docs[0]?.arquivado).toBe(true)
  })
})
