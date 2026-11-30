import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeGuideModels } from '../../helpers/guide-models'
import { memoryCollection } from '../../helpers/mongo-memory'

const mocks = vi.hoisted(() => ({
  models: null as unknown as ReturnType<typeof import('../../helpers/guide-models').fakeGuideModels>,
  sessions: null as unknown as ReturnType<typeof import('../../helpers/mongo-memory').memoryCollection>,
  audit: vi.fn(),
  sessionUpdated: vi.fn(),
  dbDown: false,
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn(async () => { if (mocks.dbDown) throw new Error('banco fora') }) }))
vi.mock('@/lib/db/models/Guide', () => ({
  get Guide() { return mocks.models.Guide },
  get GuideVersion() { return mocks.models.GuideVersion },
  get GuideView() { return mocks.models.GuideView },
}))
vi.mock('@/lib/db/models/Assistant', () => ({ get AssistantSession() { return mocks.sessions } }))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }))
vi.mock('@/features/assistant/server/sessions', () => ({ publishSessionUpdated: mocks.sessionUpdated }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/pusher/channels', () => ({ publishToChannels: vi.fn() }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { getCurrentGuide, markGuideOpened, reportMissingTargets, shouldAutoShow } from '@/features/guides/services/guide-runtime-service'
import { activateGuideVersion, publishGuide, setGuideStatus } from '@/features/guides/services/guide-service'
import { ensureFactoryGuides, resetFactorySeedForTests } from '@/features/guides/services/guide-factory'
import { FACTORY_GUIDES } from '@/features/guides/factory-content'
import { moduleTestRuntime } from '../../helpers/module-runtime'

const USER = 'cccccccccccccccccccccccc'
const actor = { userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', authId: 'auth-1' }

async function dashboard() {
  const guide = mocks.models.Guide.docs.find((doc) => doc.rota === '/{empresa}/dashboard')!
  return { id: String(guide._id), rev: guide.rev as number }
}

beforeEach(() => {
  mocks.models = fakeGuideModels()
  mocks.sessions = memoryCollection()
  mocks.audit.mockReset()
  // ZC-76: as mutações do módulo `/guias` auditam e avisam pela central.
  moduleTestRuntime()
  mocks.sessionUpdated.mockReset().mockResolvedValue(undefined)
  mocks.dbDown = false
  resetFactorySeedForTests()
})

describe('guias na tela — primeira visita e reexibição (ZC-24)', () => {
  it('semeia os guias de fábrica uma vez, publicados e ativos', async () => {
    expect(await ensureFactoryGuides()).toBeNull()
    expect(await ensureFactoryGuides()).toBeNull()
    expect(mocks.models.Guide.docs.map((doc) => [doc.rota, doc.fabrica, doc.ativo, doc.versaoAtiva])).toEqual([
      ['/{empresa}/dashboard', 'dashboard', true, 1],
      ['/{empresa}/empresa', 'cadastro-empresa', true, 1],
      ['/{empresa}/clientes', 'clientes', true, 1],
      ['/{empresa}/configuracoes/garimpeiro', 'garimpeiro', true, 1],
    ])
    expect(mocks.models.GuideVersion.docs).toHaveLength(FACTORY_GUIDES.length)
  })

  it('guia de fábrica arquivado nunca é recriado; rota com guia do dono não recebe o de fábrica', async () => {
    await ensureFactoryGuides()
    const { id, rev } = await dashboard()
    await setGuideStatus(id, { rev, arquivado: true }, actor)
    resetFactorySeedForTests()
    await ensureFactoryGuides()
    expect(mocks.models.Guide.docs.filter((doc) => doc.rota === '/{empresa}/dashboard')).toHaveLength(1)
  })

  it('falha da semeadura volta como aviso para o card (não só no log)', async () => {
    mocks.dbDown = true
    expect(await ensureFactoryGuides()).toMatch(/guias de fábrica/)
  })

  it('primeira visita abre sozinho; depois de aberto, não abre mais (vale em qualquer empresa)', async () => {
    await ensureFactoryGuides()
    const first = await getCurrentGuide('/acme/dashboard', USER)
    expect(first.exibirAgora).toBe(true)
    expect(first.guia?.conteudo.titulo).toBe('Conhecendo o dashboard')
    const { sessaoId } = await markGuideOpened(first.guia!.id, first.guia!.versao, USER, null)
    expect(sessaoId).toBeTruthy()
    expect(mocks.sessionUpdated).toHaveBeenCalledWith(USER, sessaoId)
    expect((await getCurrentGuide('/outra-empresa/dashboard', USER)).exibirAgora).toBe(false)
  })

  it('abrir de novo reaproveita a mesma sessão do guia (uma por pessoa e guia)', async () => {
    await ensureFactoryGuides()
    const { guia } = await getCurrentGuide('/acme/dashboard', USER)
    const a = await markGuideOpened(guia!.id, guia!.versao, USER, null)
    const b = await markGuideOpened(guia!.id, guia!.versao, USER, null)
    expect(a.sessaoId).toBe(b.sessaoId)
    expect(mocks.sessions.docs).toHaveLength(1)
    expect(mocks.sessions.docs[0]).toMatchObject({ tipo: 'guia', title: 'Conhecendo o dashboard', titleSource: 'manual' })
  })

  it('v2 sem reexibir não aparece; v3 com reexibir aparece uma vez; reativar a v1 não reaparece', async () => {
    await ensureFactoryGuides()
    const { guia } = await getCurrentGuide('/acme/dashboard', USER)
    await markGuideOpened(guia!.id, 1, USER, null)
    const base = guia!.conteudo
    let { rev } = await dashboard()
    const v2 = await publishGuide(guia!.id, { rev, notas: '', reexibir: false, conteudo: { ...base, titulo: 'v2' } }, actor)
    expect((await getCurrentGuide('/acme/dashboard', USER)).exibirAgora).toBe(false)
    const v3 = await publishGuide(guia!.id, { rev: v2.rev, notas: '', reexibir: true, conteudo: { ...base, titulo: 'v3' } }, actor)
    expect((await getCurrentGuide('/acme/dashboard', USER)).exibirAgora).toBe(true)
    await markGuideOpened(guia!.id, 3, USER, null)
    expect((await getCurrentGuide('/acme/dashboard', USER)).exibirAgora).toBe(false)
    rev = v3.rev
    await activateGuideVersion(guia!.id, 1, rev, actor)
    expect((await getCurrentGuide('/acme/dashboard', USER)).exibirAgora).toBe(false)
  })

  it('shouldAutoShow: nunca viu → sim; reexibir só para versão posterior à vista', () => {
    expect(shouldAutoShow(null, { versao: 1, reexibir: false })).toBe(true)
    expect(shouldAutoShow({ versaoVista: 2 }, { versao: 3, reexibir: true })).toBe(true)
    expect(shouldAutoShow({ versaoVista: 3 }, { versao: 1, reexibir: true })).toBe(false)
    expect(shouldAutoShow({ versaoVista: 1 }, { versao: 2, reexibir: false })).toBe(false)
  })

  it('tela fora do catálogo, guia inativo e banco fora do ar: sem guia, sem erro', async () => {
    await ensureFactoryGuides()
    expect(await getCurrentGuide('/', USER)).toEqual({ guia: null, exibirAgora: false })
    expect(await getCurrentGuide('/sign-in', USER)).toEqual({ guia: null, exibirAgora: false })
    expect(await getCurrentGuide('/acme/funil', USER)).toEqual({ guia: null, exibirAgora: false })
    const { id, rev } = await dashboard()
    await setGuideStatus(id, { rev, ativo: false }, actor)
    expect((await getCurrentGuide('/acme/dashboard', USER)).guia).toBeNull()
    mocks.dbDown = true
    resetFactorySeedForTests()
    expect(await getCurrentGuide('/acme/empresa', USER)).toEqual({ guia: null, exibirAgora: false })
  })

  it('elemento ausente: só os da versão ativa contam, e o aviso acumula', async () => {
    await ensureFactoryGuides()
    const { guia } = await getCurrentGuide('/acme/dashboard', USER)
    expect(await reportMissingTargets(guia!.id, 1, ['dashboard.filtros', 'empresa.aba.tema'])).toEqual({ registrados: 1 })
    await reportMissingTargets(guia!.id, 1, ['dashboard.filtros'])
    expect(await reportMissingTargets(guia!.id, 9, ['dashboard.filtros'])).toEqual({ registrados: 0 })
    const doc = mocks.models.Guide.docs.find((item) => String(item._id) === guia!.id)!
    expect(doc.alvosAusentes).toEqual([expect.objectContaining({ alvo: 'dashboard.filtros', versao: 1, vezes: 2 })])
  })

  it('relatos concorrentes do mesmo elemento viram uma entrada só, com a contagem somada', async () => {
    await ensureFactoryGuides()
    const { guia } = await getCurrentGuide('/acme/dashboard', USER)
    await Promise.all([1, 2, 3].map(() => reportMissingTargets(guia!.id, 1, ['dashboard.filtros'])))
    const doc = mocks.models.Guide.docs.find((item) => String(item._id) === guia!.id)!
    expect(doc.alvosAusentes).toEqual([expect.objectContaining({ alvo: 'dashboard.filtros', versao: 1, vezes: 3 })])
  })
})
