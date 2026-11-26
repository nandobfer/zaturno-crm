import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose, { Types } from 'mongoose'

/**
 * Renomeação do Agente Classificador (ZC-48) contra um MongoDB REAL: `renameCollection`, `$rename`, índices e
 * marcadores não se reproduzem em mock. Só roda com `MONGODB_TEST_URI` (ex.:
 * `mongodb://127.0.0.1:27017/?directConnection=true`); usa um banco descartável e apaga-o ao final. No CI, fica pulado.
 */

const URI = process.env.MONGODB_TEST_URI

const mocks = vi.hoisted(() => ({ recordAudit: vi.fn(), runAfterResponse: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/after-response', () => ({ runAfterResponse: mocks.runAfterResponse }))

import {
  DONE_MARKER,
  DONE_WINDOW_MS,
  OLD,
  RECLASSIFY_MARKER,
  agentRenameClassificadorMigration,
  renameAiFeatures,
  renameAssistantTools,
  renameCollections,
  renameCronJob,
  renameFields,
  renameGuides,
  renameMarkers,
  renameReportsAndUsage,
  renameRolePermissions,
  renameTokenDomains,
  scheduleReclassification,
} from '@/lib/db/migrations/agent-rename-classificador'
import { grantClassificadorPermissions } from '@/lib/db/migrations/classificador'
import { CLASSIFICADOR_JOB_ID } from '@/lib/integrations/catalog'

const db = () => mongoose.connection.db!
const col = (name: string) => db().collection(name)
const companyId = new Types.ObjectId()

describe.skipIf(!URI)('renomeação do Agente Classificador no MongoDB real (ZC-48)', () => {
  beforeAll(async () => {
    await mongoose.connect(URI!, { dbName: `zc48_rename_${Date.now()}_${process.pid}`, autoIndex: false })
  })
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  beforeEach(async () => {
    vi.clearAllMocks()
    for (const { name } of await db().listCollections().toArray()) await col(name).drop()
  })

  it('renomeia os marcadores e a concessão única não volta a dar as permissões tiradas pelo admin', async () => {
    await col('schema_migrations').insertMany([{ _id: `${OLD}:grants` as never, em: new Date('2026-01-01') }, { _id: `${OLD}:compras-crm` as never, em: new Date('2026-01-01') }])
    await col('roles').insertOne({ slug: 'vendedor', nome: 'Vendedor', permissoes: ['clients.view'] })

    expect(await renameMarkers(db())).toBe(2)
    expect(await renameMarkers(db())).toBe(0)
    expect((await col('schema_migrations').find({}).toArray()).map((doc) => doc._id).sort()).toEqual(['classificador:compras-crm', 'classificador:grants'])
    expect(await grantClassificadorPermissions()).toBe(0)
    expect((await col('roles').findOne({ slug: 'vendedor' }))!.permissoes).toEqual(['clients.view'])
  })

  it('troca as chaves dos perfis globais e da empresa sem duplicar, audita e não mexe no coringa', async () => {
    await col('roles').insertMany([
      { slug: 'gerente', permissoes: ['clients.view', `${OLD}.opportunities`, `${OLD}.results`] },
      { slug: 'local', companyId, permissoes: [`${OLD}.configure`, 'classificador.configure'] },
      { slug: 'admin', permissoes: ['*'] },
    ])
    expect(await renameRolePermissions(db())).toBe(2)
    expect((await col('roles').findOne({ slug: 'gerente' }))!.permissoes).toEqual(['clients.view', 'classificador.opportunities', 'classificador.results'])
    expect((await col('roles').findOne({ slug: 'local' }))!.permissoes).toEqual(['classificador.configure'])
    expect((await col('roles').findOne({ slug: 'admin' }))!.permissoes).toEqual(['*'])
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Perfil', companyId, depois: { permissoes: ['classificador.configure'] } }))
    expect(await renameRolePermissions(db())).toBe(0)
  })

  it('usos de IA mudam de id preservando a configuração; o novo, se já existe, vale', async () => {
    const settings = { enabled: true, provider: 'openai', model: 'gpt-5', fallback: { provider: 'anthropic', model: 'x', variant: null } }
    await col('ai_feature_settings').insertMany([
      { feature: OLD, settings: { enabled: true } },
      { feature: `${OLD}-weights`, settings },
      { feature: `${OLD}-explanation`, settings: { enabled: false } },
      { feature: 'classificador-explanation', settings: { enabled: true } },
    ])
    expect(await renameAiFeatures(db())).toEqual(['classificador', 'classificador-explanation', 'classificador-weights'])
    expect((await col('ai_feature_settings').findOne({ feature: 'classificador-weights' }))!.settings).toEqual(settings)
    expect((await col('ai_feature_settings').findOne({ feature: 'classificador-explanation' }))!.settings).toEqual({ enabled: true })
    expect(await col('ai_feature_settings').countDocuments({ feature: { $regex: OLD } })).toBe(0)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'UsoIA', antes: { feature: `${OLD}-weights` }, depois: { feature: 'classificador-weights' } }))
  })

  it('ferramentas desligadas, confirmações do assistente e domínios dos tokens passam ao nome novo', async () => {
    await col('ai_feature_settings').insertOne({ feature: 'assistant', settings: { disabledTools: [`${OLD}_status`, 'agenda_listar'], confirmationOverrides: { [`clientes_${OLD}`]: true, agenda_criar: false } } })
    await col('personal_api_tokens').insertOne({ nome: 't', dominios: [OLD, 'clientes', 'classificador'] })
    expect(await renameAssistantTools(db())).toBe(true)
    expect(await renameAssistantTools(db())).toBe(false)
    expect((await col('ai_feature_settings').findOne({ feature: 'assistant' }))!.settings).toEqual({
      disabledTools: ['classificador_status', 'agenda_listar'],
      confirmationOverrides: { clientes_classificador: true, agenda_criar: false },
    })
    expect(await renameTokenDomains(db())).toBe(1)
    expect((await col('personal_api_tokens').findOne({}))!.dominios).toEqual(['classificador', 'clientes'])
  })

  it('rotina salva troca id e rótulo mantendo o agendamento; o estado de execução acompanha', async () => {
    const schedule = { type: 'daily', time: '05:30' }
    await col('integration_configs').insertOne({ integrationId: 'crons', publicValues: { jobs: [{ id: `${OLD}-classificar`, label: 'Classificar a base de clientes (Agente Garimpeiro)', kind: 'internal', schedule, enabled: false }] } })
    await col('integration_cron_jobs').insertOne({ jobId: `${OLD}-classificar`, scheduleSignature: 's', nextRunAt: new Date() })
    expect(await renameCronJob(db())).toEqual({ configs: 1, state: 1 })
    const [job] = (await col('integration_configs').findOne({}))!.publicValues.jobs
    expect(job).toEqual({ id: CLASSIFICADOR_JOB_ID, label: 'Classificar a base de clientes (Agente Classificador)', kind: 'internal', schedule, enabled: false })
    expect(await col('integration_cron_jobs').countDocuments({ jobId: CLASSIFICADOR_JOB_ID })).toBe(1)
    expect(await renameCronJob(db())).toEqual({ configs: 0, state: 0 })
  })

  it('renomeia as coleções com os índices; com as duas preenchidas, copia o que falta e apaga a antiga', async () => {
    await col(`${OLD}_settings`).insertOne({ companyId, ativo: true })
    await col(`${OLD}_affinities`).createIndex({ companyId: 1, produtoA: 1, produtoB: 1 }, { unique: true })
    await col(`${OLD}_affinities`).insertOne({ companyId, produtoA: new Types.ObjectId(), produtoB: new Types.ObjectId() })
    const kept = new Types.ObjectId()
    await col('classificador_class_changes').insertOne({ _id: kept, companyId, versao: 'nova' })
    await col(`${OLD}_class_changes`).insertMany([{ _id: kept, companyId, versao: 'antiga' }, { companyId, versao: 'antiga' }])

    expect((await renameCollections(db())).sort()).toEqual(['classificador_affinities', 'classificador_class_changes', 'classificador_settings'])
    const names = (await db().listCollections().toArray()).map((item) => item.name)
    expect(names.filter((name) => name.includes(OLD))).toEqual([])
    expect(await col('classificador_settings').countDocuments({ ativo: true })).toBe(1)
    expect((await col('classificador_affinities').indexes()).some((index) => index.unique && index.key.produtoA === 1)).toBe(true)
    expect(await col('classificador_class_changes').countDocuments({})).toBe(2)
    expect((await col('classificador_class_changes').findOne({ _id: kept }))!.versao).toBe('nova')
  })

  it('campos mudam de nome com o valor inteiro (inclusive null); onde os dois existem vale o novo; índices recriados', async () => {
    await col('clients').createIndex({ companyId: 1, [`${OLD}.classeId`]: 1 })
    await col('clients').insertMany([
      { companyId, razaoSocial: 'A', [OLD]: { classeId: 'c1', nota: 80 } },
      { companyId, razaoSocial: 'B', [OLD]: null },
      { companyId, razaoSocial: 'C', [OLD]: { nota: 1 }, classificador: { nota: 99 } },
    ])
    await col('campaign_recipients').insertOne({ companyId, [OLD]: { motivo: 'recompra' } })
    await col('campaigns').insertOne({ companyId, segmento: { filtros: { [OLD]: { classes: ['Ouro'] } } } })
    await col('audience_presets').insertOne({ companyId, filtros: { [OLD]: { recompra: ['momento'] } } })

    const counts = await renameFields(db())
    expect(counts).toMatchObject({ clients: 3, campaign_recipients: 1, campaigns: 1, audience_presets: 1 })
    expect((await col('clients').findOne({ razaoSocial: 'A' }))!.classificador).toEqual({ classeId: 'c1', nota: 80 })
    const b = (await col('clients').findOne({ razaoSocial: 'B' }))!
    expect(b.classificador).toBeNull()
    expect(OLD in b).toBe(false)
    expect((await col('clients').findOne({ razaoSocial: 'C' }))!.classificador).toEqual({ nota: 99 })
    expect((await col('campaigns').findOne({}))!.segmento.filtros).toEqual({ classificador: { classes: ['Ouro'] } })
    expect((await col('audience_presets').findOne({}))!.filtros).toEqual({ classificador: { recompra: ['momento'] } })
    const keys = (await col('clients').indexes()).flatMap((index) => Object.keys(index.key))
    expect(keys.some((key) => key.startsWith(`${OLD}.`))).toBe(false)
    expect(keys).toContain('classificador.classeId')
    expect((await col('campaign_recipients').indexes()).flatMap((index) => Object.keys(index.key))).toContain('classificador.motivo')
  })

  it('relatórios gerados e logs de consumo de IA passam aos ids novos', async () => {
    const filtros = [{ rotulo: 'Recompra', valor: 'No momento' }]
    await col('report_files').insertMany([{ tipo: `${OLD}_oportunidades`, titulo: 'Oportunidades de recompra', filtros }, { tipo: 'dashboard', filtros: [] }])
    await col('ai_usage_logs').insertMany([{ feature: `${OLD}-affinities` }, { feature: 'summary' }])
    expect(await renameReportsAndUsage(db())).toEqual({ reports: 1, usage: 1 })
    expect(await col('report_files').findOne({ titulo: 'Oportunidades de recompra' })).toMatchObject({ tipo: 'classificador_oportunidades', filtros })
    expect((await col('ai_usage_logs').find({}).toArray()).map((doc) => doc.feature).sort()).toEqual(['classificador-affinities', 'summary'])
  })

  it('guia da rota antiga é recriado na nova com versões e "já viu" copiados e texto trocado; o antigo é arquivado', async () => {
    const oldId = new Types.ObjectId()
    await col('guides').insertOne({ _id: oldId, rota: `/{empresa}/${OLD}/oportunidades`, ativo: true, arquivado: false, versaoAtiva: 1, ultimaVersao: 1, rascunho: { titulo: 'Rascunho do Garimpeiro' }, rev: 4, alvosAusentes: [{ alvo: 'x' }], fabrica: 'f', criadoPor: 'u1' })
    await col('guide_versions').insertOne({ guideId: oldId, versao: 1, conteudo: { passos: [{ texto: 'O Agente Garimpeiro indica clientes.' }] }, notas: 'Primeira do Garimpeiro', reexibir: false, publicadoPor: 'u1', publicadoEm: new Date() })
    await col('guide_views').insertOne({ userId: 'u2', guideId: oldId, versaoVista: 1, primeiraVez: new Date(), ultimaVez: new Date() })

    expect(await renameGuides(db())).toBe(1)
    const created = (await col('guides').findOne({ rota: '/{empresa}/classificador/oportunidades' }))!
    expect(created).toMatchObject({ ativo: true, arquivado: false, versaoAtiva: 1, rev: 0, alvosAusentes: [], rascunho: { titulo: 'Rascunho do Classificador' } })
    expect('fabrica' in created).toBe(false)
    expect(await col('guide_versions').findOne({ guideId: created._id })).toMatchObject({ versao: 1, conteudo: { passos: [{ texto: 'O Agente Classificador indica clientes.' }] }, notas: 'Primeira do Classificador' })
    expect(await col('guide_views').findOne({ guideId: created._id })).toMatchObject({ userId: 'u2', versaoVista: 1 })
    expect(await col('guides').findOne({ _id: oldId })).toMatchObject({ arquivado: true, ativo: false })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'Guia', acao: 'CRIAR' }))
    expect(await renameGuides(db())).toBe(0)
  })

  it('com guia já na rota nova, só arquiva o antigo, sem copiar', async () => {
    await col('guides').insertMany([
      { rota: `/{empresa}/${OLD}/resultado`, arquivado: false, ativo: true },
      { rota: '/{empresa}/classificador/resultado', arquivado: false, ativo: false },
    ])
    expect(await renameGuides(db())).toBe(1)
    expect(await col('guides').countDocuments({ rota: '/{empresa}/classificador/resultado' })).toBe(1)
    expect(await col('guides').countDocuments({ arquivado: false, rota: { $regex: OLD } })).toBe(0)
  })

  it('reclassificação de conferência é agendada uma vez e não volta depois do marcador', async () => {
    expect(await scheduleReclassification(db())).toBe(true)
    expect(await scheduleReclassification(db())).toBe(false)
    expect(mocks.runAfterResponse).toHaveBeenCalledTimes(1)
    expect(mocks.runAfterResponse).toHaveBeenCalledWith('classificador-reclassificar', expect.any(Function))
  })

  it('grava o marcador de conclusão e, passada a janela do deploy, o boot não varre mais as coleções', async () => {
    await col('schema_migrations').insertOne({ _id: RECLASSIFY_MARKER as never, em: new Date() })
    await agentRenameClassificadorMigration.run()
    expect(await col('schema_migrations').findOne({ _id: DONE_MARKER as never })).toBeTruthy()

    // Dentro da janela, uma instância antiga que gravou o nome antigo ainda é corrigida.
    await col('clients').insertOne({ companyId, razaoSocial: 'Na janela', [OLD]: { nota: 5 } })
    await agentRenameClassificadorMigration.run()
    expect((await col('clients').findOne({ razaoSocial: 'Na janela' }))!.classificador).toEqual({ nota: 5 })

    // Depois da janela, a migração sai cedo.
    await col('schema_migrations').updateOne({ _id: DONE_MARKER as never }, { $set: { em: new Date(Date.now() - DONE_WINDOW_MS - 1000) } })
    await col('clients').insertOne({ companyId, razaoSocial: 'Depois', [OLD]: { nota: 7 } })
    await agentRenameClassificadorMigration.run()
    expect((await col('clients').findOne({ razaoSocial: 'Depois' }))![OLD]).toEqual({ nota: 7 })
  })

  it('a migração inteira é idempotente: a segunda execução não muda nada', async () => {
    await col('clients').insertOne({ companyId, razaoSocial: 'X', [OLD]: { nota: 10 } })
    await col('schema_migrations').insertOne({ _id: RECLASSIFY_MARKER as never, em: new Date() })
    await agentRenameClassificadorMigration.run()
    const snapshot = await col('clients').find({}).toArray()
    await agentRenameClassificadorMigration.run()
    expect(await col('clients').find({}).toArray()).toEqual(snapshot)
    expect(snapshot[0]!.classificador).toEqual({ nota: 10 })
  })
})
