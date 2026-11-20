import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({ requireCompany: vi.fn(), list: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/campaigns/services/campaign-template-service', () => ({ listApprovedTemplates: mocks.list }))

import { GET } from '@/app/api/[slug]/conversations/whatsapp-templates/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const get = () => GET(new NextRequest('http://x'), { params: Promise.resolve({ slug: 'acme' }) })
const list = { registrationId: 'reg', isGlobalWaba: false, numero: 'Acme', templates: [{ templateId: 't1', name: 'boas_vindas' }], lastSyncedAt: null, syncError: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue(list)
})

describe('GET /api/{slug}/conversations/whatsapp-templates', () => {
  it('slug inexistente/sem acesso → 404; sem conversations.send_template → 403', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    const ctx = companyCtx(['gerente'])
    mocks.requireCompany.mockResolvedValueOnce({ ...ctx, can: (key: string) => key !== 'conversations.send_template' && ctx.can(key as never) })
    expect((await get()).status).toBe(403)
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('devolve a lista no formato do mapa da campanha (mesma função de listagem)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await get()
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual(list)
  })
})
