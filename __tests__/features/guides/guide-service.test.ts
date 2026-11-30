import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeGuideModels } from '../../helpers/guide-models'

const mocks = vi.hoisted(() => ({ models: null as unknown as ReturnType<typeof import('../../helpers/guide-models').fakeGuideModels> }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/Guide', () => ({
  get Guide() { return mocks.models.Guide },
  get GuideVersion() { return mocks.models.GuideVersion },
  get GuideView() { return mocks.models.GuideView },
}))
vi.mock('@/lib/db/models/User', () => ({ User: { find: () => ({ select: () => ({ lean: async () => [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', nome: 'Ana' }] }) }) } }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import {
  activateGuideVersion,
  createGuide,
  discardGuideDraft,
  getGuideDetail,
  listGuides,
  publishGuide,
  saveGuideDraft,
  setGuideStatus,
} from '@/features/guides/services/guide-service'
import type { GuideContent } from '@/features/guides/schemas'
import { moduleTestRuntime } from '../../helpers/module-runtime'

/** ZC-76: as regras são do módulo `/guias` da biblioteca; a auditoria e o aviso passam pela central. */
let central: ReturnType<typeof moduleTestRuntime>

const actor = { userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', authId: 'auth-1' }
const content = (texto: string, alvos: string[] = ['dashboard.filtros']): GuideContent => ({
  titulo: 'Conhecendo o dashboard',
  passos: [{ id: 'p1', titulo: 'Filtros', texto, alvos, pularSemAlvo: false, acoes: [] }],
})

async function published(texto = 'Primeira') {
  const { id, rev } = await createGuide({ rota: '/{empresa}/dashboard', titulo: 'Dashboard' }, actor)
  const result = await publishGuide(id, { rev, notas: '', reexibir: false, conteudo: content(texto) }, actor)
  return { id, ...result }
}

beforeEach(() => {
  mocks.models = fakeGuideModels()
  central = moduleTestRuntime()
})

describe('integração Guias — versões (ZC-24)', () => {
  it('cria o guia inativo com rascunho; uma rota não aceita dois guias (409)', async () => {
    const created = await createGuide({ rota: '/{empresa}/dashboard', titulo: 'Dashboard' }, actor)
    const detail = await getGuideDetail(created.id)
    expect(detail).toMatchObject({ ativo: false, versaoAtiva: null, rota: '/{empresa}/dashboard', escopo: 'empresa' })
    expect(detail.rascunho?.passos).toHaveLength(1)
    await expect(createGuide({ rota: '/{empresa}/dashboard', titulo: 'Outro' }, actor)).rejects.toMatchObject({ status: 409, code: 'GUIDE_ROUTE_TAKEN' })
    expect(central.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'GuiaPrimeirosPassos', acao: 'CRIAR' }))
  })

  it('publica a v1 (vira a ativa e liga o guia), audita resumido e avisa o card', async () => {
    const { id, versao } = await published()
    expect(versao).toBe(1)
    const detail = await getGuideDetail(id)
    expect(detail).toMatchObject({ ativo: true, versaoAtiva: 1, rascunho: null })
    expect(detail.vigente?.conteudo.passos[0]?.texto).toBe('Primeira')
    const audit = central.audit.mock.calls.find(([input]) => input.acao === 'PUBLICAR')![0]
    expect(audit.depois).toMatchObject({ versao: 1, passos: 1, alvos: ['dashboard.filtros'], reexibir: false })
    expect(JSON.stringify(audit.depois)).not.toContain('Primeira')
    expect(central.trigger).toHaveBeenCalledWith('private-integration-guides', 'guides-updated', { guideId: id })
  })

  it('conteúdo igual ao vigente é recusado (400) e nada é gravado', async () => {
    const { id, rev } = await published('Igual')
    await expect(publishGuide(id, { rev, notas: '', reexibir: false, conteudo: content('Igual') }, actor)).rejects.toMatchObject({ status: 400, code: 'GUIDE_UNCHANGED' })
    expect(mocks.models.GuideVersion.docs).toHaveLength(1)
  })

  it('corrida: a publicação com a revisão antiga recebe 409 e não audita', async () => {
    const { id, rev } = await published()
    await publishGuide(id, { rev, notas: '', reexibir: false, conteudo: content('Segunda') }, actor)
    central.audit.mockClear()
    await expect(publishGuide(id, { rev, notas: '', reexibir: false, conteudo: content('Terceira') }, actor)).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' })
    expect(central.audit).not.toHaveBeenCalled()
    expect(mocks.models.GuideVersion.docs).toHaveLength(2)
  })

  it('tornar ativa reativa a própria versão (sem criar outra), auditada de/para', async () => {
    const first = await published('v1')
    const second = await publishGuide(first.id, { rev: first.rev, notas: 'nova', reexibir: false, conteudo: content('v2') }, actor)
    const result = await activateGuideVersion(first.id, 1, second.rev, actor)
    expect(result.versao).toBe(1)
    expect(mocks.models.GuideVersion.docs).toHaveLength(2)
    expect((await getGuideDetail(first.id)).vigente?.conteudo.passos[0]?.texto).toBe('v1')
    expect(central.audit).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'ATIVAR_VERSAO', antes: { versaoAtiva: 2 }, depois: { versaoAtiva: 1 } }))
  })

  it('rascunho não mexe na vigente; Desfazer volta para a vigente', async () => {
    const { id, rev } = await published('vigente')
    const saved = await saveGuideDraft(id, { rev, conteudo: content('rascunho') }, actor)
    let detail = await getGuideDetail(id)
    expect(detail.rascunho?.passos[0]?.texto).toBe('rascunho')
    expect(detail.vigente?.conteudo.passos[0]?.texto).toBe('vigente')
    await discardGuideDraft(id, saved.rev, actor)
    detail = await getGuideDetail(id)
    expect(detail.rascunho).toBeNull()
  })

  it('elemento de outra tela é recusado (400) — só os elementos da rota ou do menu', async () => {
    const { id, rev } = await published()
    await expect(saveGuideDraft(id, { rev, conteudo: content('x', ['empresa.aba.tema']) }, actor)).rejects.toMatchObject({ status: 400, code: 'GUIDE_TARGET_OUTSIDE_ROUTE' })
    await expect(saveGuideDraft(id, { rev, conteudo: content('x', ['menu.item.produtos']) }, actor)).resolves.toMatchObject({ rev: rev + 1 })
  })

  it('ativar exige versão publicada; arquivar desliga e libera a rota; desarquivar com a rota ocupada dá 409', async () => {
    const created = await createGuide({ rota: '/{empresa}/empresa', titulo: 'Empresa' }, actor)
    await expect(setGuideStatus(created.id, { rev: created.rev, ativo: true }, actor)).rejects.toMatchObject({ status: 400, code: 'GUIDE_NOT_PUBLISHED' })
    const archived = await setGuideStatus(created.id, { rev: created.rev, arquivado: true }, actor)
    expect(central.audit).toHaveBeenLastCalledWith(expect.objectContaining({ acao: 'ARQUIVAR' }))
    await createGuide({ rota: '/{empresa}/empresa', titulo: 'Outro' }, actor)
    await expect(setGuideStatus(created.id, { rev: archived.rev, arquivado: false }, actor)).rejects.toMatchObject({ status: 409, code: 'GUIDE_ROUTE_TAKEN' })
    expect((await listGuides('arquivados')).map((guide) => guide.id)).toEqual([created.id])
  })
})
