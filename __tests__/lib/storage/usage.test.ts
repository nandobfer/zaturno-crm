import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn(), publish: vi.fn(), warn: vi.fn() }))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/db/models/StorageUsageLog', () => ({ StorageUsageLog: { create: mocks.create } }))
vi.mock('@/lib/pusher/channels', () => ({ integrationChannel: (id: string) => `private-integration-${id}`, publishToChannels: mocks.publish }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ warn: mocks.warn }), logger: { error: vi.fn(), warn: vi.fn() } }))

import { resetStorageUsagePublishThrottle, saveStorageUsage } from '@/lib/storage/usage'

const ID = 'b'.repeat(24)

beforeEach(() => {
  vi.clearAllMocks()
  resetStorageUsagePublishThrottle()
})

describe('saveStorageUsage', () => {
  it('grava empresa, recurso, categoria e volume — sem a chave — e avisa a aba Consumo', async () => {
    await saveStorageUsage({ operation: 'upload', key: `companies/${ID}/products/p/imagem.png`, ok: true, bytes: 2048, durationMs: 12 })
    const doc = mocks.create.mock.calls[0]![0]
    expect(doc).toMatchObject({ companyId: ID, resource: 'products', operation: 'upload', category: 'gravacao', ok: true, error: null, bytes: 2048, durationMs: 12, audience: null })
    expect(JSON.stringify(doc)).not.toContain('imagem.png')
    expect(mocks.publish).toHaveBeenCalledWith(['private-integration-storage_s3'], 'storage-usage-recorded', {})
  })

  it('URL de leitura é acesso sem volume; falha guarda o erro', async () => {
    await saveStorageUsage({ operation: 'download_url', key: `companies/${ID}/logo-1.png`, audience: 'browser', ok: false, error: new Error('sem credenciais'), durationMs: 3 })
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ category: 'acesso', resource: 'logo', bytes: null, ok: false, error: 'Error: sem credenciais', audience: 'browser' })
  })

  it('limita o aviso de tempo real a um a cada 10 s', async () => {
    await saveStorageUsage({ operation: 'read', key: 'k', ok: true, bytes: 1, durationMs: 1 })
    await saveStorageUsage({ operation: 'read', key: 'k', ok: true, bytes: 1, durationMs: 1 })
    expect(mocks.create).toHaveBeenCalledTimes(2)
    expect(mocks.publish).toHaveBeenCalledTimes(1)
  })

  it('falha ao gravar só vira log (nunca quebra o uso do storage)', async () => {
    mocks.create.mockRejectedValueOnce(new Error('mongo fora'))
    await expect(saveStorageUsage({ operation: 'head', key: `companies/${ID}/quotes/q/a.pdf`, ok: true, durationMs: 1 })).resolves.toBeUndefined()
    expect(mocks.warn).toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })
})
