import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'crypto'

const mocks = vi.hoisted(() => ({
  loadStoredIntegration: vi.fn(),
  invalidateStoredIntegrations: vi.fn(),
  updateOne: vi.fn(),
  save: vi.fn(),
  logAuditAction: vi.fn(),
  statusFindOne: vi.fn(),
  rescheduleJobs: vi.fn(),
}))

vi.mock('@/lib/integrations/store', () => ({
  loadStoredIntegration: mocks.loadStoredIntegration,
  loadStoredIntegrations: vi.fn(),
  invalidateStoredIntegrations: mocks.invalidateStoredIntegrations,
  INTEGRATION_CACHE_TTL_MS: 30_000,
}))
vi.mock('@/lib/db', () => ({
  dbConnect: vi.fn(),
  logAuditAction: mocks.logAuditAction,
  AcaoAuditoria: { CRIAR: 'CRIAR', ATUALIZAR: 'ATUALIZAR' },
  createAuditContext: (userId: string) => ({ userId }),
}))
vi.mock('@/lib/db/models/Integration', () => {
  function Integration(this: Record<string, unknown>, data: Record<string, unknown>) {
    Object.assign(this, data)
    this.set = vi.fn()
    this.save = mocks.save
  }
  ;(Integration as unknown as { updateOne: typeof mocks.updateOne }).updateOne = mocks.updateOne
  return { Integration }
})
vi.mock('@/lib/db/models/IntegrationStatus', () => ({
  IntegrationStatus: { findOne: () => ({ lean: mocks.statusFindOne }), find: () => ({ lean: async () => [] }) },
}))
vi.mock('@/lib/db/models/CronJobState', () => ({ CronJobState: { find: () => ({ lean: async () => [] }), findOne: () => ({ lean: async () => null }) } }))
vi.mock('@/lib/db/models/IntegrationLog', () => ({ IntegrationLog: {} }))
vi.mock('@/features/integrations/scheduler/cron-scheduler', () => ({ rescheduleJobs: mocks.rescheduleJobs }))

import { encryptSecret, isEncryptedSecret } from '@/lib/crypto/secretBox'
import type { CronJobConfig } from '@/lib/integrations/catalog'
import {
  getIntegrationDetail,
  IntegrationUpdateError,
  jobsToReschedule,
  listIntegrations,
  updateCronJob,
  updateIntegration,
} from '@/features/integrations/services/integration-service'

const saved = { ...process.env }
const actor = { userId: 'mongo-1', authId: 'auth-1' }

beforeEach(() => {
  vi.clearAllMocks()
  process.env.INTEGRATIONS_ENCRYPTION_KEY = randomBytes(32).toString('base64')
  for (const name of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_ACCESS_KEY_ID', 'S3_SECRET_KEY', 'S3_SECRET_ACCESS_KEY']) delete process.env[name]
  mocks.statusFindOne.mockResolvedValue(null)
})

afterEach(() => {
  process.env = { ...saved }
})

const storedDoc = () => ({
  integrationId: 'storage_s3',
  environment: 'interno',
  debugMode: false,
  publicValues: { endpoint: 'https://s3.antigo', bucket: 'crm' },
  secretValues: { accessKey: encryptSecret('token-antigo') },
})

describe('getIntegrationDetail', () => {
  it('nunca devolve o valor de um segredo — só se está configurado e a origem', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    const detail = await getIntegrationDetail('storage_s3', true)

    expect(JSON.stringify(detail)).not.toContain('token-antigo')
    expect(detail.secrets.accessKey).toEqual({ configured: true, source: 'db', unreadable: false })
    expect(detail.secrets.secretKey.configured).toBe(false)
    expect(detail.publicValues.endpoint).toBe('https://s3.antigo')
    expect(detail.health.status).toBe('unknown')
  })
})

describe('listIntegrations — configured', () => {
  const onlyStorage = (key: string) => key === 'integrations.storage_s3.view'

  it('false quando falta campo obrigatório (segredo secretKey ausente)', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    const [storage] = await listIntegrations(onlyStorage as never)
    expect(storage.id).toBe('storage_s3')
    expect(storage.configured).toBe(false)
  })

  it('true com todos os obrigatórios preenchidos (públicos e segredos legíveis)', async () => {
    const doc = storedDoc()
    mocks.loadStoredIntegration.mockResolvedValue({ ...doc, secretValues: { ...doc.secretValues, secretKey: encryptSecret('segredo') } })
    const [storage] = await listIntegrations(onlyStorage as never)
    expect(storage.configured).toBe(true)
  })
})

describe('updateIntegration', () => {
  it('criptografa segredo novo, limpa com null e audita sem expor valores', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())

    await updateIntegration(
      'storage_s3',
      {
        publicValues: { endpoint: 'https://s3.novo' },
        secrets: { accessKey: { action: 'set', value: 'token-novo' }, secretKey: { action: 'clear' } },
        environment: 'externo',
      },
      actor,
    )

    const [filter, update] = mocks.updateOne.mock.calls[0]
    expect(filter).toEqual({ integrationId: 'storage_s3' })
    expect(update._auditContext).toEqual({ userId: 'auth-1' })
    expect(update.$set['publicValues.endpoint']).toBe('https://s3.novo')
    expect(update.$set.environment).toBe('externo')
    expect(isEncryptedSecret(update.$set['secretValues.accessKey'])).toBe(true)
    expect(JSON.stringify(update)).not.toContain('token-novo')
    expect(update.$set['secretValues.secretKey']).toBeNull()
    expect(mocks.invalidateStoredIntegrations).toHaveBeenCalled()

    const audit = mocks.logAuditAction.mock.calls[0][0]
    expect(audit).toMatchObject({ entidade: 'Integracao', entidadeId: 'storage_s3', acao: 'ATUALIZAR' })
    expect(audit.dadosNovos).toMatchObject({ endpoint: 'https://s3.novo', accessKey: '(alterado)', secretKey: '(removido)' })
    expect(JSON.stringify(audit)).not.toContain('token-novo')
  })

  it('não grava nem audita quando nada mudou', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    await updateIntegration('storage_s3', { publicValues: { endpoint: 'https://s3.antigo' } }, actor)
    expect(mocks.updateOne).not.toHaveBeenCalled()
    expect(mocks.logAuditAction).not.toHaveBeenCalled()
  })

  it('recusa salvar segredo sem a chave de criptografia (409 acionável)', async () => {
    delete process.env.INTEGRATIONS_ENCRYPTION_KEY
    mocks.loadStoredIntegration.mockResolvedValue(null)

    const error = await updateIntegration('storage_s3', { secrets: { accessKey: { action: 'set', value: 'x' } } }, actor).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(IntegrationUpdateError)
    expect((error as IntegrationUpdateError).status).toBe(409)
    expect((error as Error).message).toMatch(/INTEGRATIONS_ENCRYPTION_KEY/)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('a API key dos provedores de IA só é gravada pelo chaveiro: o PATCH genérico recusa', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    const error = await updateIntegration('ai_openai', { secrets: { apiKey: { action: 'set', value: 'sk-1' } } }, actor).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntegrationUpdateError)
    expect((error as Error).message).toBe('Gerencie esta chave na lista Chaves de API do provedor')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('o token do agente e o segredo do webhook do Engramind só são gravados pela configuração automática', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    for (const key of ['agentToken', 'webhookSecret']) {
      const error = await updateIntegration('engramind', { secrets: { [key]: { action: 'set', value: 'eng.tk_x.segredo' } } }, actor).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(IntegrationUpdateError)
      expect((error as Error).message).toBe('Este segredo é gravado pela configuração automática da integração')
    }
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('cria o documento no primeiro salvamento quando não houve seed', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(null)
    await updateIntegration('storage_s3', { debugMode: true }, actor)
    expect(mocks.save).toHaveBeenCalled()
    expect(mocks.logAuditAction.mock.calls[0][0].acao).toBe('CRIAR')
  })
})

const job = (over: Partial<CronJobConfig> = {}): CronJobConfig => ({
  id: 'cancel',
  label: 'Cancelar',
  kind: 'http',
  path: '/api/routines/cancel-pending-or-rejected-negotiations',
  schedule: { type: 'daily', time: '17:30' },
  enabled: true,
  ...over,
})

describe('jobsToReschedule', () => {
  it('inclui agendamento alterado, rotina nova e religada; ignora inalterada e desligada', () => {
    const previous = [job(), job({ id: 'off', enabled: false }), job({ id: 'same' })]
    const next = [
      job({ schedule: { type: 'daily', time: '08:51' } }),
      job({ id: 'off', enabled: true }),
      job({ id: 'same' }),
      job({ id: 'nova' }),
      job({ id: 'desligada', enabled: false }),
    ]
    expect(jobsToReschedule(previous, next).map((j) => j.id)).toEqual(['cancel', 'off', 'nova'])
  })

  it('mudar só a janela de horário recalcula a próxima (ZC-64)', () => {
    const schedule = { type: 'interval' as const, minutes: 120 }
    const previous = [job({ schedule }), job({ id: 'janela', schedule: { ...schedule, window: { start: '08:00', end: '18:00' } } })]
    const next = [
      job({ schedule: { ...schedule, window: { start: '08:00', end: '18:00' } } }),
      job({ id: 'janela', schedule: { ...schedule, window: { start: '09:00', end: '18:00' } } }),
    ]
    expect(jobsToReschedule(previous, next).map((j) => j.id)).toEqual(['cancel', 'janela'])
    expect(jobsToReschedule(previous, previous)).toEqual([])
  })
})

describe('updateIntegration("crons")', () => {
  it('recalcula já o nextRunAt da rotina cujo agendamento mudou', async () => {
    mocks.loadStoredIntegration.mockResolvedValue({
      integrationId: 'crons',
      environment: 'interno',
      debugMode: false,
      publicValues: { schedulerEnabled: true, jobs: [job()] },
      secretValues: {},
    })
    const edited = job({ schedule: { type: 'daily', time: '08:51' } })
    await updateIntegration('crons', { publicValues: { jobs: [edited] } } as never, actor)
    expect(mocks.rescheduleJobs).toHaveBeenCalledWith([edited])
  })

  it('não recalcula quando só outros campos mudaram', async () => {
    mocks.loadStoredIntegration.mockResolvedValue({
      integrationId: 'crons',
      environment: 'interno',
      debugMode: false,
      publicValues: { schedulerEnabled: true, jobs: [job()] },
      secretValues: {},
    })
    await updateIntegration('crons', { publicValues: { schedulerEnabled: false } } as never, actor)
    expect(mocks.rescheduleJobs).not.toHaveBeenCalled()
  })
})

describe('updateCronJob (rotina espelhada na aba do Agente Garimpeiro, ZC-50)', () => {
  const garimpeiro = job({ id: 'garimpeiro-prospectar', label: 'Agente Garimpeiro', kind: 'internal', path: undefined, schedule: { type: 'interval', minutes: 30 } })
  const savedJobs = (update: { $set: Record<string, unknown> }) => (update.$set['publicValues.jobs'] ?? (update.$set.publicValues as { jobs?: unknown } | undefined)?.jobs) as CronJobConfig[]
  const stored = () => ({ integrationId: 'crons', environment: 'interno', debugMode: false, publicValues: { schedulerEnabled: true, jobs: [job(), garimpeiro] }, secretValues: {} })

  it('troca só a rotina pedida, grava pela integração Crons e reagenda', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(stored())
    await updateCronJob('garimpeiro-prospectar', { schedule: { type: 'interval', minutes: 60 }, enabled: true }, actor)
    const [, update] = mocks.updateOne.mock.calls[0]
    const jobs = savedJobs(update)
    expect(jobs.find((item) => item.id === 'cancel')).toEqual(job())
    expect(jobs.find((item) => item.id === 'garimpeiro-prospectar')?.schedule).toEqual({ type: 'interval', minutes: 60 })
    expect(mocks.rescheduleJobs).toHaveBeenCalledWith([expect.objectContaining({ id: 'garimpeiro-prospectar' })])
  })

  it('desligar numa tela grava enabled: false na única rotina (vale nas duas)', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(stored())
    await updateCronJob('garimpeiro-prospectar', { schedule: garimpeiro.schedule, enabled: false }, actor)
    const [, update] = mocks.updateOne.mock.calls[0]
    expect(savedJobs(update).find((item) => item.id === 'garimpeiro-prospectar')?.enabled).toBe(false)
  })

  it('rotina inexistente ou agendamento inválido é recusado sem gravar', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(stored())
    await expect(updateCronJob('nao-existe', { schedule: garimpeiro.schedule, enabled: true }, actor)).rejects.toBeInstanceOf(IntegrationUpdateError)
    await expect(updateCronJob('garimpeiro-prospectar', { schedule: { type: 'interval', minutes: 0 }, enabled: true }, actor)).rejects.toBeInstanceOf(IntegrationUpdateError)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})

describe('documentação Swagger (swaggerUrl)', () => {
  it('grava, audita e devolve a documentação no detalhe', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    const detail = await updateIntegration('storage_s3', { swaggerUrl: ' https://s3.exemplo.com/docs ' }, actor, { canExplore: true })
    const [, update] = mocks.updateOne.mock.calls[0]
    expect(update.$set.swaggerUrl).toBe('https://s3.exemplo.com/docs')
    expect(mocks.logAuditAction).toHaveBeenCalledWith(
      expect.objectContaining({
        dadosAnteriores: { swaggerUrl: null },
        dadosNovos: { swaggerUrl: 'https://s3.exemplo.com/docs' },
      }),
    )
    expect(detail.canExplore).toBe(true)
  })

  it('vazio limpa a documentação; igual à salva não grava', async () => {
    mocks.loadStoredIntegration.mockResolvedValue({ ...storedDoc(), swaggerUrl: 'https://s3.exemplo.com/docs' })
    await updateIntegration('storage_s3', { swaggerUrl: 'https://s3.exemplo.com/docs' }, actor)
    expect(mocks.updateOne).not.toHaveBeenCalled()

    await updateIntegration('storage_s3', { swaggerUrl: '' }, actor)
    expect(mocks.updateOne.mock.calls[0][1].$set.swaggerUrl).toBeNull()
  })

  it('sem adaptador do explorador, o detalhe não informa autenticação', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    const detail = await getIntegrationDetail('storage_s3', false, false)
    expect(detail.explorerAuth).toBeNull()
    expect(detail.swaggerUrl).toBeNull()
    const smtp = await getIntegrationDetail('smtp', false, false)
    expect(smtp.explorerAuth).toBeNull()
  })
})

describe('documentação gerenciada da API do CRM', () => {
  const byId = (smartdesk: Record<string, unknown> | null) => (id: string) =>
    Promise.resolve(
      id === 'crons'
        ? { integrationId: 'crons', environment: 'interno', debugMode: false, publicValues: { internalBaseUrl: 'https://crm.exemplo.com/' }, secretValues: {} }
        : smartdesk,
    )

  it('deriva a URL da especificação da URL interna, ignorando valor salvo, e sinaliza travada', async () => {
    mocks.loadStoredIntegration.mockImplementation(
      byId({ integrationId: 'crm_api', environment: 'interno', debugMode: false, swaggerUrl: 'https://antiga/docs', publicValues: {}, secretValues: {} }),
    )
    const detail = await getIntegrationDetail('crm_api', true, true)
    expect(detail.swaggerUrl).toBe('https://crm.exemplo.com/api/openapi.json')
    expect(detail.swaggerUrlManaged).toBe(true)
  })

  it('recusa alterar a documentação gerenciada sem gravar nem auditar', async () => {
    mocks.loadStoredIntegration.mockImplementation(byId(null))
    const error = await updateIntegration('crm_api', { swaggerUrl: 'https://outra/docs' }, actor).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntegrationUpdateError)
    expect((error as Error).message).toMatch(/servida pelo próprio CRM/)
    expect(mocks.updateOne).not.toHaveBeenCalled()
    expect(mocks.logAuditAction).not.toHaveBeenCalled()
  })

  it('integrações externas continuam editáveis', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(storedDoc())
    const detail = await getIntegrationDetail('storage_s3', true)
    expect(detail.swaggerUrlManaged).toBe(false)
  })
})

describe('updateIntegration("pusher") — cluster ou host próprio', () => {
  const pusherDoc = (publicValues: Record<string, unknown>) => ({
    integrationId: 'pusher',
    environment: 'externo',
    debugMode: false,
    publicValues: { appId: 'app', key: 'key', cluster: 'sa1', ...publicValues },
    secretValues: {},
  })

  it('recusa trocar para host próprio sem a URL do servidor, sem gravar', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(pusherDoc({ mode: 'cluster' }))
    const error = await updateIntegration('pusher', { publicValues: { mode: 'host' } }, actor).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntegrationUpdateError)
    expect((error as Error).message).toBe('URL do servidor: preenchimento obrigatório')
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })

  it('grava o modo host com a URL e preserva o cluster salvo', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(pusherDoc({ mode: 'cluster' }))
    await updateIntegration('pusher', { publicValues: { mode: 'host', url: 'http://devteam-soketi:6001' } }, actor)
    const [, update] = mocks.updateOne.mock.calls[0]
    expect(update.$set['publicValues.mode']).toBe('host')
    expect(update.$set['publicValues.url']).toBe('http://devteam-soketi:6001')
    expect(update.$set).not.toHaveProperty('publicValues.cluster')
  })

  it('não exige a URL quando só campos do modo cluster mudam', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(pusherDoc({ mode: 'cluster' }))
    await updateIntegration('pusher', { publicValues: { cluster: 'us2' } }, actor)
    expect(mocks.updateOne.mock.calls[0][1].$set['publicValues.cluster']).toBe('us2')
  })
})

describe('updateIntegration("pagamentos") — uma chave por modo (ZC-23)', () => {
  const paymentsDoc = (publicValues: Record<string, unknown>, secretValues: Record<string, unknown> = {}) => ({
    integrationId: 'pagamentos',
    environment: 'interno',
    debugMode: false,
    publicValues: { gateway: 'abacatepay', ...publicValues },
    secretValues,
  })

  it('trocar para Produção sem a chave de produção é recusado, sem gravar; com a chave, grava e as duas ficam guardadas', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(paymentsDoc({ modo: 'teste' }, { apiKeyTeste: encryptSecret('abc_dev_1') }))
    const error = await updateIntegration('pagamentos', { publicValues: { modo: 'producao' } }, actor).catch((e: unknown) => e)
    expect((error as Error).message).toBe('Chave de API de produção: preenchimento obrigatório')
    expect(mocks.updateOne).not.toHaveBeenCalled()
    await updateIntegration('pagamentos', { publicValues: { modo: 'producao' }, secrets: { apiKeyProducao: { action: 'set', value: 'abc_prod_1' } } }, actor)
    const [, update] = mocks.updateOne.mock.calls[0]
    expect(update.$set['publicValues.modo']).toBe('producao')
    expect(isEncryptedSecret(update.$set['secretValues.apiKeyProducao'])).toBe(true)
    expect(update.$set).not.toHaveProperty('secretValues.apiKeyTeste')
  })

  it('limpar a chave do modo em uso é recusado; a do outro modo pode ser limpa', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(paymentsDoc({ modo: 'teste' }, { apiKeyTeste: encryptSecret('abc_dev_1'), apiKeyProducao: encryptSecret('abc_prod_1') }))
    const error = await updateIntegration('pagamentos', { secrets: { apiKeyTeste: { action: 'clear' } } } as never, actor).catch((e: unknown) => e)
    expect((error as Error).message).toBe('Chave de API do Modo Teste: preenchimento obrigatório')
    await updateIntegration('pagamentos', { secrets: { apiKeyProducao: { action: 'clear' } } } as never, actor)
    expect(mocks.updateOne).toHaveBeenCalled()
  })

  it('os segredos do webhook só são gravados pelo registro: o PATCH genérico recusa', async () => {
    mocks.loadStoredIntegration.mockResolvedValue(paymentsDoc({ modo: 'teste' }))
    const error = await updateIntegration('pagamentos', { secrets: { webhookSecretTeste: { action: 'set', value: 'x'.repeat(64) } } }, actor).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntegrationUpdateError)
    expect(mocks.updateOne).not.toHaveBeenCalled()
  })
})
