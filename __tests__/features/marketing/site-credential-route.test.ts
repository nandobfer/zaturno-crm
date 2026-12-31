import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

/** Credencial privada do site (ZC-94): recusas da rota real antes de qualquer mudança. O uso único está no teste com MongoDB. */

const mocks = vi.hoisted(() => ({ issue: vi.fn(), revoke: vi.fn(), confirm: vi.fn(), can: true }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: async () => ({ companyId: 'c1', auth: { userId: 'u1', user: {} }, can: () => mocks.can }) }))
vi.mock('@/lib/auth/terms', () => ({ assertTermsAccepted: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/features/marketing/sites/services/site-service', () => ({ issueCredential: mocks.issue, revokeCredential: mocks.revoke, confirmCredentialOperation: mocks.confirm }))

import { DELETE, POST } from '@/app/api/[slug]/marketing/sites/[siteId]/credential/route'
import { POST as CONFIRM } from '@/app/api/[slug]/marketing/sites/[siteId]/credential/confirmation/route'

const PROOF = 'p'.repeat(43)
const HEADERS = { origin: 'https://crm.test', 'content-type': 'application/json', cookie: '__Secure-authjs.session-token=sessao-1' }
async function call(handler: typeof POST, body: unknown, headers: Record<string, string | undefined> = {}) {
  const sent = Object.fromEntries(Object.entries({ ...HEADERS, ...headers }).filter(([, value]) => value !== undefined)) as Record<string, string>
  const response = await handler(new NextRequest('https://crm.test/api/acme/marketing/sites/s1/credential', { method: 'POST', headers: sent, body: typeof body === 'string' ? body : JSON.stringify(body) }), { params: Promise.resolve({ slug: 'acme', siteId: 's1' }) })
  return { status: response.status, body: await response.json() }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://crm.test')
  mocks.can = true
  mocks.issue.mockResolvedValue({ credencial: 'zms_nova' })
  mocks.confirm.mockResolvedValue({ confirmacao: PROOF })
})

describe('rotas da credencial privada', () => {
  const refusals: Array<[string, Record<string, string | undefined>, unknown, number]> = [
    ['outro endereço do mesmo domínio', { origin: 'https://outro.crm.test' }, { operacao: 'trocar', confirmacao: PROOF }, 403],
    ['sem Origin', { origin: undefined }, { operacao: 'trocar', confirmacao: PROOF }, 403],
    ['formulário HTML', { 'content-type': 'application/x-www-form-urlencoded' }, 'operacao=trocar', 415],
    ['texto simples', { 'content-type': 'text/plain' }, { operacao: 'trocar', confirmacao: PROOF }, 415],
    ['sem a confirmação', {}, { operacao: 'trocar' }, 400],
    ['sem corpo', {}, '', 400],
    ['sem o cookie da sessão', { cookie: undefined }, { operacao: 'trocar', confirmacao: PROOF }, 403],
  ]
  it.each(refusals)('%s é recusado sem tocar na credencial', async (_, headers, body, status) => {
    expect((await call(POST, body, headers)).status).toBe(status)
    expect(mocks.issue).not.toHaveBeenCalled()
  })

  it('revogar e pedir a confirmação têm as mesmas guardas', async () => {
    for (const handler of [DELETE, CONFIRM]) expect((await call(handler, { confirmacao: PROOF, operacao: 'trocar' }, { origin: 'https://outro.crm.test' })).status).toBe(403)
    expect([mocks.revoke.mock.calls.length, mocks.confirm.mock.calls.length]).toEqual([0, 0])
  })

  it('a tela do CRM passa, e a impressão muda com a sessão sem expor o cookie', async () => {
    expect((await call(CONFIRM, { operacao: 'trocar' })).body.data).toEqual({ confirmacao: PROOF })
    expect((await call(POST, { operacao: 'trocar', confirmacao: PROOF })).status).toBe(201)
    await call(POST, { operacao: 'trocar', confirmacao: PROOF }, { cookie: '__Secure-authjs.session-token=sessao-2' })
    const [first, second] = mocks.issue.mock.calls.map(([, , input]) => input.sessao as string)
    expect(mocks.confirm.mock.calls[0]![3]).toBe(first)
    expect(first).not.toBe(second)
    expect(first).not.toContain('sessao-1')
  })

  it('sem permissão: 403', async () => {
    mocks.can = false
    expect((await call(POST, { operacao: 'trocar', confirmacao: PROOF })).status).toBe(403)
    expect(mocks.issue).not.toHaveBeenCalled()
  })
})
