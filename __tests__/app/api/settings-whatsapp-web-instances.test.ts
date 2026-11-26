import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/**
 * Rotas das instâncias de WhatsApp Web (ZC-47): empresa (404), permissão (403, R3: as mesmas chaves dos números da Meta —
 * view vê, select ativa/desativa, edit faz o resto), validação Zod e o caminho feliz chamando o serviço.
 */

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  listInstances: vi.fn(),
  createInstance: vi.fn(),
  setInstanceActive: vi.fn(),
  connectInstance: vi.fn(),
  deleteInstance: vi.fn(),
  saveInstancePhoneReply: vi.fn(),
  runInstanceAction: vi.fn(),
  startHistorySync: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/features/whatsapp/evolution/server/instances', () => ({
  listInstances: mocks.listInstances,
  createInstance: mocks.createInstance,
  setInstanceActive: mocks.setInstanceActive,
  connectInstance: mocks.connectInstance,
  deleteInstance: mocks.deleteInstance,
  saveInstancePhoneReply: mocks.saveInstancePhoneReply,
  runInstanceAction: mocks.runInstanceAction,
  getInstanceLive: vi.fn(),
  renameInstance: vi.fn(),
}))
vi.mock('@/features/whatsapp/evolution/server/history-sync', () => ({ startHistorySync: mocks.startHistorySync, getHistorySync: vi.fn() }))

import { GET as LIST, POST as CREATE } from '@/app/api/[slug]/settings/whatsapp/web/instances/route'
import { DELETE } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/route'
import { PUT as ACTIVE } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/active/route'
import { POST as CONNECT } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/connect/route'
import { PUT as PHONE_REPLY } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/phone-reply/route'
import { POST as LOGOUT } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/logout/route'
import { POST as HISTORY } from '@/app/api/[slug]/settings/whatsapp/web/instances/[instanceId]/history-sync/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx } from '../../helpers/auth'

const ID = 'abababababababababababab'
const url = 'http://x/api/acme/settings/whatsapp/web/instances'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const one = { params: Promise.resolve({ slug: 'acme', instanceId: ID }) }
const json = (method: string, body: unknown) => new NextRequest(url, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const without = (...keys: string[]) => {
  const ctx = companyCtx(['admin'])
  return { ...ctx, can: (key: string) => !keys.includes(key) && ctx.can(key) }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.listInstances.mockResolvedValue({ instances: [], disponivel: true, uso: {} })
  mocks.createInstance.mockResolvedValue({ instance: { id: ID }, webhook: { ok: true, erro: null } })
  mocks.setInstanceActive.mockResolvedValue({ id: ID, ativo: false })
  mocks.connectInstance.mockResolvedValue({ id: ID })
  mocks.saveInstancePhoneReply.mockResolvedValue({ id: ID })
  mocks.runInstanceAction.mockResolvedValue({ id: ID })
  mocks.startHistorySync.mockResolvedValue({ id: 's1', status: 'pendente' })
})

describe('/api/{slug}/settings/whatsapp/web/instances', () => {
  it('caminho feliz: lista, cria (201, com a origem para o webhook), conecta por código e salva a regra R4', async () => {
    expect((await LIST(new NextRequest(url), params)).status).toBe(200)
    const created = await CREATE(json('POST', { rotulo: ' Comercial ' }), params)
    expect(created.status).toBe(201)
    expect(mocks.createInstance).toHaveBeenCalledWith(expect.anything(), { rotulo: 'Comercial' }, 'http://x')
    expect((await CONNECT(json('POST', { mode: 'pairing', numero: '+55 (31) 99999-0000' }), one)).status).toBe(200)
    expect(mocks.connectInstance).toHaveBeenCalledWith(expect.anything(), ID, { mode: 'pairing', numero: '5531999990000' }, 'http://x')
    expect((await PHONE_REPLY(json('PUT', { modo: 'pausar_tempo', minutos: 45 }), one)).status).toBe(200)
    expect(mocks.saveInstancePhoneReply).toHaveBeenCalledWith(expect.anything(), ID, { modo: 'pausar_tempo', minutos: 45 })
    expect((await HISTORY(new NextRequest(url, { method: 'POST' }), one)).status).toBe(202)
  })

  it('payload inválido: 400 sem chamar o serviço (rótulo vazio, telefone curto, modo desconhecido)', async () => {
    expect((await CREATE(json('POST', { rotulo: '  ' }), params)).status).toBe(400)
    expect((await CONNECT(json('POST', { mode: 'pairing', numero: '123' }), one)).status).toBe(400)
    expect((await PHONE_REPLY(json('PUT', { modo: 'sempre', minutos: 10 }), one)).status).toBe(400)
    expect(mocks.createInstance).not.toHaveBeenCalled()
    expect(mocks.connectInstance).not.toHaveBeenCalled()
  })

  it('R3: Ativo exige settings.whatsapp.select (edit não basta); o resto exige settings.whatsapp.edit; ver exige view', async () => {
    expect((await ACTIVE(json('PUT', { ativo: false }), one)).status).toBe(200)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.select'))
    expect((await ACTIVE(json('PUT', { ativo: false }), one)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.edit'))
    expect((await CREATE(json('POST', { rotulo: 'A' }), params)).status).toBe(403)
    expect((await CONNECT(json('POST', { mode: 'qr' }), one)).status).toBe(403)
    expect((await LOGOUT(new NextRequest(url, { method: 'POST' }), one)).status).toBe(403)
    expect((await DELETE(new NextRequest(url, { method: 'DELETE' }), one)).status).toBe(403)
    expect((await PHONE_REPLY(json('PUT', { modo: 'pausar_turno', minutos: 30 }), one)).status).toBe(403)
    expect((await HISTORY(new NextRequest(url, { method: 'POST' }), one)).status).toBe(403)
    expect((await LIST(new NextRequest(url), params)).status).toBe(200)
    mocks.requireCompany.mockResolvedValue(without('settings.whatsapp.view'))
    expect((await LIST(new NextRequest(url), params)).status).toBe(403)
    expect(mocks.setInstanceActive).toHaveBeenCalledTimes(1)
    expect([mocks.createInstance, mocks.connectInstance, mocks.runInstanceAction, mocks.deleteInstance, mocks.saveInstancePhoneReply, mocks.startHistorySync].every((fn) => fn.mock.calls.length === 0)).toBe(true)
  })

  it('slug inexistente ou sem acesso: 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await LIST(new NextRequest(url), params)).status).toBe(404)
    expect((await CREATE(json('POST', { rotulo: 'A' }), params)).status).toBe(404)
    expect((await ACTIVE(json('PUT', { ativo: true }), one)).status).toBe(404)
  })
})
