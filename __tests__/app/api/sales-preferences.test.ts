import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  settingsFindOne: vi.fn(),
  settingsUpsert: vi.fn(),
  prefFindOne: vi.fn(),
  prefUpdateOne: vi.fn(),
  branchFind: vi.fn(),
  recordAudit: vi.fn(),
  publish: vi.fn(),
}))

const chain = (value: unknown) => {
  const query = { select: () => query, lean: () => Promise.resolve(value) }
  return query
}

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { warn: vi.fn() }, loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/db/models/SalesSettings', () => ({
  SalesSettings: { findOne: (...a: unknown[]) => chain(mocks.settingsFindOne(...a)), findOneAndUpdate: (...a: unknown[]) => chain(mocks.settingsUpsert(...a)) },
}))
vi.mock('@/lib/db/models/UserPreference', () => ({ UserPreference: { findOne: (...a: unknown[]) => chain(mocks.prefFindOne(...a)), updateOne: mocks.prefUpdateOne } }))
vi.mock('@/lib/db/models/Branch', () => ({ Branch: { find: (...a: unknown[]) => chain(mocks.branchFind(...a)) } }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/lib/pusher/channels', () => ({ publishCompanyEvent: mocks.publish, companyBranchChannel: (companyId: string, branchId: string) => `private-company-${companyId}-branch-${branchId}` }))

import * as settingsRoute from '@/app/api/[slug]/settings/sales-preferences/route'
import * as preferenceRoute from '@/app/api/[slug]/me/preferences/client-history/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { buildAuthContext, buildCompanyContext } from '@/lib/auth/context'
import { companyCtx, IDS, makeCompany, makeRoleRow, makeUser, vinculo } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const settingsReq = (method = 'GET', body?: unknown) =>
  new NextRequest('http://localhost/api/acme/settings/sales-preferences', { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } })
const prefReq = (method = 'GET', body?: unknown) =>
  new NextRequest('http://localhost/api/acme/me/preferences/client-history', { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } })

const ctxWith = (role: string, keep: (key: string) => boolean) =>
  buildCompanyContext(buildAuthContext(makeUser([], [vinculo(IDS.companyA, [IDS.branch1])], { cargos: [makeRoleRow(role, { permissoes: makeRoleRow(role).permissoes.filter(keep) })] })), makeCompany())!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settingsFindOne.mockReturnValue(null)
  mocks.prefFindOne.mockReturnValue(null)
  mocks.branchFind.mockReturnValue([{ _id: IDS.branch1 }])
  mocks.settingsUpsert.mockImplementation((_filter: unknown, update: { $set: Record<string, unknown> }) => {
    const value = update.$set['historicoCliente.exibirCanceladas'] as boolean
    mocks.settingsFindOne.mockReturnValue({ _id: 's1', historicoCliente: { exibirCanceladas: value }, updatedAt: new Date() })
    return { _id: 's1', historicoCliente: { exibirCanceladas: value } }
  })
})

describe('/api/{slug}/settings/sales-preferences', () => {
  it('padrão sem documento: exibe as canceladas; quem pode alterar recebe podeEditar', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const body = await (await settingsRoute.GET(settingsReq(), params)).json()
    expect(body.data).toMatchObject({ exibirCanceladas: true, podeEditar: true })
  })

  it('alterar grava, audita (antes/depois) e avisa a empresa em tempo real', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const response = await settingsRoute.PUT(settingsReq('PUT', { exibirCanceladas: false }), params)
    expect(response.status).toBe(200)
    expect((await response.json()).data.exibirCanceladas).toBe(false)
    const [filter] = mocks.settingsUpsert.mock.calls[0] as [Record<string, unknown>]
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ConfiguracaoVendas', antes: { exibirCanceladas: true }, depois: { exibirCanceladas: false } }))
    expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, event: 'sales-settings-updated', payload: {} }))
  })

  it('CA-05: sem settings.sales.preferences.edit vê somente leitura e o PUT responde 403', async () => {
    mocks.requireCompany.mockResolvedValue(ctxWith('gerente', (key) => key !== 'settings.sales.preferences.edit'))
    expect((await (await settingsRoute.GET(settingsReq(), params)).json()).data.podeEditar).toBe(false)
    expect((await settingsRoute.PUT(settingsReq('PUT', { exibirCanceladas: false }), params)).status).toBe(403)
    expect(mocks.settingsUpsert).not.toHaveBeenCalled()
  })

  it('corpo inválido → 400; CA-09: slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(companyCtx(['gerente']))
    expect((await settingsRoute.PUT(settingsReq('PUT', { exibirCanceladas: 'sim' }), params)).status).toBe(400)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await settingsRoute.GET(settingsReq(), params)).status).toBe(404)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await settingsRoute.PUT(settingsReq('PUT', { exibirCanceladas: false }), params)).status).toBe(404)
  })
})

describe('/api/{slug}/me/preferences/client-history', () => {
  it('sem preferência própria, segue o padrão da empresa (CA-03)', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.settingsFindOne.mockReturnValue({ historicoCliente: { exibirCanceladas: false } })
    const body = await (await preferenceRoute.GET(prefReq(), params)).json()
    expect(body.data).toEqual({ empresa: false, usuario: null, efetiva: false })
  })

  it('CA-04: a preferência própria sobrescreve a empresa, por usuário e empresa; DELETE volta a seguir a empresa', async () => {
    const ctx = companyCtx(['vendedor'])
    mocks.requireCompany.mockResolvedValue(ctx)
    mocks.settingsFindOne.mockReturnValue({ historicoCliente: { exibirCanceladas: false } })
    mocks.prefFindOne.mockReturnValue({ historicoCliente: { exibirCanceladas: true } })
    const put = await (await preferenceRoute.PUT(prefReq('PUT', { exibirCanceladas: true }), params)).json()
    expect(put.data).toEqual({ empresa: false, usuario: true, efetiva: true })
    const [filter, update] = mocks.prefUpdateOne.mock.calls[0] as [Record<string, unknown>, { $set: Record<string, unknown> }]
    expect(String(filter.companyId)).toBe(IDS.companyA)
    expect(String(filter.userId)).toBe(ctx.auth.userId)
    expect(update.$set['historicoCliente.exibirCanceladas']).toBe(true)

    mocks.prefFindOne.mockReturnValue({ historicoCliente: { exibirCanceladas: null } })
    const del = await (await preferenceRoute.DELETE(prefReq('DELETE'), params)).json()
    expect(del.data).toEqual({ empresa: false, usuario: null, efetiva: false })
    expect((mocks.prefUpdateOne.mock.calls[1] as [unknown, { $set: Record<string, unknown> }])[1].$set['historicoCliente.exibirCanceladas']).toBeNull()
  })

  it('sem proposals.view e quotes.view → 403; slug inexistente → 404', async () => {
    mocks.requireCompany.mockResolvedValueOnce(ctxWith('diretoria', (key) => key !== 'proposals.view' && key !== 'quotes.view'))
    expect((await preferenceRoute.GET(prefReq(), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await preferenceRoute.PUT(prefReq('PUT', { exibirCanceladas: true }), params)).status).toBe(404)
    expect(mocks.prefUpdateOne).not.toHaveBeenCalled()
  })
})
