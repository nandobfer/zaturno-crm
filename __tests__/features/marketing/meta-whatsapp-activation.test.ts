import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ session: 1, find: vi.fn() }))
vi.mock('@/lib/db/models/User', () => ({ User: { findOne: () => ({ select: () => ({ lean: async () => ({ sessionVersion: mocks.session }) }) }) } }))
vi.mock('@/features/marketing/services/access', () => ({ assertCanManageSends: vi.fn() }))
vi.mock('@/features/marketing/conversions/destinations/meta-whatsapp/connection-service', () => ({
  findConnection: mocks.find,
  assertRevision: (doc: { revisao: number }, revisao: number) => { if (doc.revisao !== revisao) throw Object.assign(new Error('conflito'), { status: 409 }) },
}))

import { runWithTokenPrincipal } from '@/lib/auth/token-principal-store'
import { assertActivationProof, issueActivationProof } from '@/features/marketing/conversions/destinations/meta-whatsapp/activation-proof'

/** Prova da confirmação de ativar (ZC-100): vale para a sessão, o vínculo, a revisão e poucos minutos. */

const NOW = Date.UTC(2026, 11, 31, 12)
const ctxOf = (authId = 'a1', companyId = 'e1') => ({ companyId, auth: { authId } }) as never

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', 'segredo-de-teste')
  mocks.session = 1
  mocks.find.mockResolvedValue({ revisao: 4 })
})

describe('prova de ativação', () => {
  it('vale só para a pessoa, a empresa, o vínculo e a revisão confirmados', async () => {
    const { confirmacao } = await issueActivationProof(ctxOf(), 'c1', 4, NOW)
    await expect(assertActivationProof(ctxOf(), 'c1', 4, confirmacao, NOW + 1000)).resolves.toBeUndefined()
    const refused = { status: 403, code: 'ACTIVATION_NOT_CONFIRMED' }
    await expect(assertActivationProof(ctxOf('a2'), 'c1', 4, confirmacao, NOW)).rejects.toMatchObject(refused)
    await expect(assertActivationProof(ctxOf('a1', 'e2'), 'c1', 4, confirmacao, NOW)).rejects.toMatchObject(refused)
    await expect(assertActivationProof(ctxOf(), 'c2', 4, confirmacao, NOW)).rejects.toMatchObject(refused)
    await expect(assertActivationProof(ctxOf(), 'c1', 5, confirmacao, NOW)).rejects.toMatchObject(refused)
  })

  it('ausente, adulterada, vencida ou de uma sessão encerrada não ativa', async () => {
    const { confirmacao } = await issueActivationProof(ctxOf(), 'c1', 4, NOW)
    const [expires, signature] = confirmacao.split('.')
    for (const value of [undefined, '', 'x.y', `${Number(expires) + 1}.${signature}`]) await expect(assertActivationProof(ctxOf(), 'c1', 4, value, NOW)).rejects.toMatchObject({ status: 403 })
    await expect(assertActivationProof(ctxOf(), 'c1', 4, confirmacao, NOW + 5 * 60_000)).rejects.toMatchObject({ status: 403 })
    mocks.session = 2
    await expect(assertActivationProof(ctxOf(), 'c1', 4, confirmacao, NOW)).rejects.toMatchObject({ status: 403 })
  })

  it('não é emitida para uma revisão antiga, e a ferramenta não precisa dela', async () => {
    await expect(issueActivationProof(ctxOf(), 'c1', 3, NOW)).rejects.toMatchObject({ status: 409 })
    await expect(runWithTokenPrincipal({ authId: 'a', userId: 'u', tokenId: 't', prefixo: 'p' }, () => assertActivationProof(ctxOf(), 'c1', 4, undefined, NOW))).resolves.toBeUndefined()
  })
})
