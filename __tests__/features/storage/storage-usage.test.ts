import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const COMPANY_ID = vi.hoisted(() => 'aaaaaaaaaaaaaaaaaaaaaaaa')
const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  aggregate: vi.fn(),
  listPage: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: mocks.getAuthContext }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/db/models/StorageUsageLog', () => ({ StorageUsageLog: { aggregate: mocks.aggregate } }))
vi.mock('@/lib/db/models/Company', () => ({
  Company: { find: () => ({ select: () => ({ lean: async () => [{ _id: COMPANY_ID, nome: 'Acme' }] }) }) },
}))
vi.mock('@/lib/storage/s3', () => ({ listObjectsPage: mocks.listPage }))

import { GET as getUsage } from '@/app/api/storage/usage/route'
import { GET as getOccupancy } from '@/app/api/storage/occupancy/route'
import { summarizeStorageUsage, type StorageUsageRawGroup } from '@/features/storage/server/usage'
import { getStorageOccupancy, OCCUPANCY_MAX_DURATION_MS } from '@/features/storage/server/occupancy'
import { formatBytes } from '@/features/storage/usage'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const caller = (permissoes: string[]) =>
  buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { _id: 'c'.repeat(24), posicao: 1, permissoes })] }))
const noParams = { params: Promise.resolve({}) }
const request = (path: string, search = '') => new NextRequest(`http://localhost/api/storage/${path}${search}`)

const group = (id: string | null, patch: Partial<StorageUsageRawGroup> = {}): StorageUsageRawGroup => ({
  _id: id,
  requests: 3,
  failedRequests: 0,
  writes: 1,
  reads: 2,
  bytesWritten: 1024,
  bytesRead: 500,
  missingWriteBytes: 0,
  missingReadBytes: 1,
  ...patch,
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('summarizeStorageUsage', () => {
  it('soma o total e ordena por operações, com rótulo do recurso e nome da empresa', () => {
    const summary = summarizeStorageUsage(
      [group('logo', { requests: 1, writes: 0, reads: 1, bytesWritten: 0, bytesRead: 0, missingReadBytes: 1 }), group('proposals', { failedRequests: 1 })],
      [group(COMPANY_ID), group(null, { requests: 1 }), group('b'.repeat(24), { requests: 0 })],
      new Map([[COMPANY_ID, 'Acme']]),
    )
    expect(summary.total).toMatchObject({ requests: 4, failedRequests: 1, writes: 1, reads: 3, bytesWritten: 1024, bytesRead: 500, missingReadBytes: 2 })
    expect(summary.resources.map((row) => row.label)).toEqual(['PDFs de propostas', 'Logo da empresa'])
    expect(summary.companies.map((row) => row.label)).toEqual(['Acme', 'Sem empresa', 'Empresa removida'])
  })

  it('volume que nenhuma operação informou fica null (não vira zero)', () => {
    const summary = summarizeStorageUsage([group('logo', { writes: 0, bytesWritten: 0, reads: 2, bytesRead: 0, missingReadBytes: 2 })], [], new Map())
    expect(summary.total.bytesRead).toBeNull()
    expect(summary.total.bytesWritten).toBe(0)
  })
})

describe('formatBytes', () => {
  it('formata em pt-BR na base 1024', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5 GB')
  })
})

describe('GET /api/storage/usage', () => {
  it('devolve o consumo do período filtrado por createdAt', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.storage_s3.view']))
    mocks.aggregate.mockResolvedValue([{ resources: [group('proposals')], companies: [group(COMPANY_ID)] }])
    const res = await getUsage(request('usage', '?from=2026-10-01T03:00:00.000Z&to=2026-10-20T02:59:59.999Z'), noParams)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.data.total.requests).toBe(3)
    expect(body.data.companies[0].label).toBe('Acme')
    const match = mocks.aggregate.mock.calls[0]![0][0].$match
    expect(match.createdAt.$gte).toBeInstanceOf(Date)
    expect(match.createdAt.$lte).toBeInstanceOf(Date)
  })

  it('sem integrations.storage_s3.view responde 403', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.view']))
    expect((await getUsage(request('usage'), noParams)).status).toBe(403)
    expect(mocks.aggregate).not.toHaveBeenCalled()
  })

  it('período inválido responde 400', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.storage_s3.view']))
    expect((await getUsage(request('usage', '?from=ontem'), noParams)).status).toBe(400)
    expect((await getUsage(request('usage', '?from=2026-10-19T00:00:00Z&to=2026-10-01T00:00:00Z'), noParams)).status).toBe(400)
  })
})

describe('espaço ocupado', () => {
  const key = (resource: string, company = COMPANY_ID) => `companies/${company}/${resource}/x`

  it('lista todas as páginas e agrupa por recurso e por empresa', async () => {
    mocks.listPage
      .mockResolvedValueOnce({ objects: [{ key: key('proposals'), size: 100 }, { key: key('products'), size: 10 }], nextToken: 't2' })
      .mockResolvedValueOnce({ objects: [{ key: 'companies/system/teste/teste.png', size: 5 }], nextToken: null })
    const summary = await getStorageOccupancy()
    expect(mocks.listPage).toHaveBeenNthCalledWith(2, 't2')
    expect(summary.total).toEqual({ objects: 3, bytes: 115 })
    expect(summary.parcial).toBe(false)
    expect(summary.resources.map((row) => [row.label, row.bytes])).toEqual([['PDFs de propostas', 100], ['Imagens de produtos', 10], ['Outros', 5]])
    expect(summary.companies.map((row) => [row.label, row.objects])).toEqual([['Acme', 2], ['Sem empresa', 1]])
  })

  it('para no limite de tempo e marca o resultado como parcial', async () => {
    let now = 0
    mocks.listPage.mockImplementation(async () => {
      now += OCCUPANCY_MAX_DURATION_MS
      return { objects: [{ key: key('quotes'), size: 1 }], nextToken: 'mais' }
    })
    const summary = await getStorageOccupancy(() => now)
    expect(mocks.listPage).toHaveBeenCalledTimes(1)
    expect(summary.parcial).toBe(true)
  })

  it('rota: storage indisponível responde 502 com mensagem pt-BR; sem permissão 403', async () => {
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.storage_s3.view']))
    mocks.listPage.mockRejectedValue(new Error('S3 Client not initialized'))
    const res = await getOccupancy(request('occupancy'), noParams)
    expect(res.status).toBe(502)
    expect((await res.json()).error).toMatch(/Não foi possível listar o storage/)
    mocks.getAuthContext.mockResolvedValue(caller(['integrations.view']))
    expect((await getOccupancy(request('occupancy'), noParams)).status).toBe(403)
  })
})
