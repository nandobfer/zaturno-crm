import { describe, expect, it } from 'vitest'
import { buildIntegrationUpdateSchema } from '@/features/integrations/schemas/integration.schema'
import { DEFAULT_CRON_JOBS, getIntegrationDef } from '@/lib/integrations/catalog'

describe('buildIntegrationUpdateSchema', () => {
  it('aceita somente os campos da própria integração', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('storage_s3'))
    expect(schema.safeParse({ publicValues: { endpoint: 'https://s3', signedUrlExpiresSeconds: 600 } }).success).toBe(true)
    expect(schema.safeParse({ publicValues: { host: 'smtp' } }).success).toBe(false)
    expect(schema.safeParse({ secrets: { password: { action: 'clear' } } }).success).toBe(false)
  })

  it('valida limites numéricos e URLs com mensagens em pt-BR', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('storage_s3'))
    const low = schema.safeParse({ publicValues: { signedUrlExpiresSeconds: 10 } })
    expect(low.success).toBe(false)
    expect(low.error?.issues[0].message).toMatch(/mínimo/)
    expect(schema.safeParse({ publicValues: { endpoint: 'nao-e-url' } }).error?.issues[0].message).toMatch(/URL inválida/)
  })

  it('valida as rotinas de cron: caminho /api/, agendamento e ids únicos', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('crons'))
    expect(schema.safeParse({ publicValues: { jobs: DEFAULT_CRON_JOBS } }).success).toBe(true)

    const httpJob = { id: 'limpeza', label: 'Limpeza', kind: 'http', path: '/api/routines/limpeza', schedule: { type: 'daily', time: '03:00' }, enabled: true }
    expect(schema.safeParse({ publicValues: { jobs: [httpJob] } }).success).toBe(true)
    const badPath = schema.safeParse({ publicValues: { jobs: [{ ...httpJob, path: '/fora' }] } })
    expect(badPath.error?.issues[0].message).toMatch(/\/api\//)

    const badTime = schema.safeParse({
      publicValues: { jobs: [{ ...DEFAULT_CRON_JOBS[0], schedule: { type: 'daily', time: '99:00' } }] },
    })
    expect(badTime.success).toBe(false)

    const duplicated = schema.safeParse({ publicValues: { jobs: [DEFAULT_CRON_JOBS[0], DEFAULT_CRON_JOBS[0]] } })
    expect(duplicated.error?.issues[0].message).toMatch(/duplicada/)
  })

  it('aceita e preserva a janela de horário; recusa horário fora dela (ZC-64)', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('crons'))
    const window = { start: '08:00', end: '18:00' }
    const job = { id: 'limpeza', label: 'Limpeza', kind: 'http', path: '/api/routines/limpeza', schedule: { type: 'interval', minutes: 120, window }, enabled: true }
    const parsed = schema.safeParse({ publicValues: { jobs: [job] } })
    expect((parsed.data?.publicValues?.jobs as Array<{ schedule: unknown }>)[0].schedule).toEqual({ type: 'interval', minutes: 120, window })

    // Sem janela, a chave não aparece no resultado.
    const plain = schema.safeParse({ publicValues: { jobs: [{ ...job, schedule: { type: 'interval', minutes: 120 } }] } })
    expect((plain.data?.publicValues?.jobs as Array<{ schedule: object }>)[0].schedule).not.toHaveProperty('window')

    const outside = schema.safeParse({ publicValues: { jobs: [{ ...job, schedule: { type: 'daily', time: '07:00', window } }] } })
    expect(outside.success).toBe(false)
    expect(outside.error?.issues[0].message).toMatch(/fora da janela/)
  })

  it('API do CRM não aceita campos públicos nem segredos', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('crm_api'))
    expect(schema.safeParse({ publicValues: { exportToken: 'a'.repeat(64) } }).success).toBe(false)
    expect(schema.safeParse({ secrets: { token: { action: 'clear' } } }).success).toBe(false)
  })

  it('segredo exige valor não vazio ao substituir', () => {
    const schema = buildIntegrationUpdateSchema(getIntegrationDef('smtp'))
    expect(schema.safeParse({ secrets: { password: { action: 'set', value: '' } } }).success).toBe(false)
    expect(schema.safeParse({ secrets: { password: { action: 'set', value: 'x' } } }).success).toBe(true)
    expect(schema.safeParse({ secrets: { password: { action: 'set', value: 'senha com espaços' } } }).success).toBe(true)
  })

  it('campo público do tipo token aceita qualquer valor (sem mínimo nem restrição de espaços)', () => {
    const base = getIntegrationDef('smtp')
    const schema = buildIntegrationUpdateSchema({
      ...base,
      publicFields: [...base.publicFields, { key: 'apiToken', label: 'Token', kind: 'token' }],
    })
    expect(schema.safeParse({ publicValues: { apiToken: 'abc' } }).success).toBe(true)
    expect(schema.safeParse({ publicValues: { apiToken: 'com espaço' } }).success).toBe(true)
    expect(schema.safeParse({ publicValues: { apiToken: 'a'.repeat(501) } }).success).toBe(false)
  })
})
