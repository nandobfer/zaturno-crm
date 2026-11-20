import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { S3Client } from '@aws-sdk/client-s3'

const mocks = vi.hoisted(() => ({ record: vi.fn() }))

vi.mock('@/lib/integrations/config', () => ({
  getIntegration: vi.fn(async () => ({
    values: { endpoint: 'http://minio:9000', region: 'us-east-1', bucket: 'crm', signedUrlExpiresSeconds: 3600, accessKey: 'ak', secretKey: 'sk' },
    version: 'v1',
  })),
}))
vi.mock('@/lib/integrations/debug', () => ({ integrationDebug: () => ({ step: vi.fn(), error: vi.fn(), request: vi.fn(), success: vi.fn(), response: vi.fn() }) }))
vi.mock('@/lib/storage/usage', () => ({ recordStorageUsage: mocks.record }))

import { checkBucket, getFileObject, getFileUrl, getUploadUrl, headFile, listObjectsPage, uploadFile } from '@/lib/storage/s3'

const KEY = `companies/${'c'.repeat(24)}/proposals/p/proposta.pdf`
let send: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  send = vi.spyOn(S3Client.prototype, 'send')
})
afterEach(() => send.mockRestore())

describe('medição de consumo do storage', () => {
  it('upload registra gravação com o tamanho do corpo', async () => {
    send.mockResolvedValue({ ETag: 'e' } as never)
    await uploadFile(KEY, Buffer.from('12345'), 'application/pdf')
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ operation: 'upload', key: KEY, ok: true, bytes: 5 }))
  })

  it('URL assinada de leitura registra acesso sem volume; a de upload usa o tamanho declarado', async () => {
    await getFileUrl(KEY)
    await getUploadUrl(KEY, 'application/pdf', undefined, 'browser', 4096)
    expect(mocks.record.mock.calls[0]![0]).toMatchObject({ operation: 'download_url', audience: 'browser', ok: true, bytes: null })
    expect(mocks.record.mock.calls[1]![0]).toMatchObject({ operation: 'upload_url', audience: 'browser', ok: true, bytes: 4096 })
  })

  it('tamanho assinado só com signSize: o storage recusa envio de outro tamanho', async () => {
    const signedHeaders = (url: string) => new URL(url).searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? []
    expect(signedHeaders(await getUploadUrl(KEY, 'application/pdf', 120, 'browser', 4096, { signSize: true }))).toContain('content-length')
    expect(signedHeaders(await getUploadUrl(KEY, 'application/pdf', 120, 'browser', 4096))).not.toContain('content-length')
  })

  it('leitura registra o ContentLength; metadados contam como acesso sem volume transferido', async () => {
    send.mockResolvedValue({ ContentLength: 321, ContentType: 'application/pdf' } as never)
    await getFileObject(KEY)
    await headFile(KEY)
    expect(mocks.record.mock.calls[0]![0]).toMatchObject({ operation: 'read', bytes: 321 })
    expect(mocks.record.mock.calls[1]![0]).toMatchObject({ operation: 'head', bytes: null })
  })

  it('falha registra ok: false e relança o erro original', async () => {
    const error = new Error('NoSuchKey')
    send.mockRejectedValue(error as never)
    await expect(getFileObject(KEY)).rejects.toBe(error)
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ operation: 'read', ok: false, error, bytes: null }))
  })

  it('teste de conexão e listagem do bucket não são medidos', async () => {
    send.mockResolvedValue({ Contents: [{ Key: 'a', Size: 2 }], IsTruncated: true, NextContinuationToken: 't2' } as never)
    await checkBucket()
    expect(await listObjectsPage()).toEqual({ objects: [{ key: 'a', size: 2 }], nextToken: 't2' })
    expect(mocks.record).not.toHaveBeenCalled()
  })

  it('listagem sob um prefixo devolve a data de cada arquivo', async () => {
    const date = new Date('2026-11-16T10:00:00Z')
    send.mockResolvedValue({ Contents: [{ Key: 'companies/x/a', Size: 2, LastModified: date }], IsTruncated: false } as never)
    expect(await listObjectsPage(null, 'companies/x/')).toEqual({ objects: [{ key: 'companies/x/a', size: 2, lastModified: date }], nextToken: null })
    expect((send.mock.calls[0]![0] as { input: { Prefix?: string } }).input.Prefix).toBe('companies/x/')
  })
})
