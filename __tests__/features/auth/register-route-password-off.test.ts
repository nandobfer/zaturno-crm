import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * ZC-71: com o método "E-mail e senha" desligado na integração Autenticação, o autocadastro por senha fica fechado — a
 * rota pública responde 503 `SIGNUP_UNAVAILABLE` antes de qualquer gravação, e a tela de cadastro mostra
 * "Cadastro indisponível" (o Google continua sendo o caminho de entrada).
 */

const mocks = vi.hoisted(() => ({ methods: { emailPassword: false, google: true }, dbConnect: vi.fn(), exists: vi.fn(), roleIds: vi.fn() }))

vi.mock('@/features/auth/services/auth-integration', () => ({ getSignInMethods: async () => mocks.methods }))
vi.mock('@/lib/db', () => ({ dbConnect: mocks.dbConnect }))
vi.mock('@/lib/db/models/User', () => ({ User: { exists: mocks.exists } }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/register/route'
import { isPasswordSignupAvailable } from '@/features/auth/services/signup-settings'

const valid = { empresa: { nome: 'Acme', slug: 'acme' }, nome: 'Ana Souza', email: 'ana@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 1 }
const post = () => POST(new NextRequest('http://crm.test/api/auth/register', { method: 'POST', body: JSON.stringify(valid) }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.methods = { emailPassword: false, google: true }
})

describe('autocadastro com "E-mail e senha" desligado', () => {
  it('POST /api/auth/register responde 503 SIGNUP_UNAVAILABLE sem tocar no banco', async () => {
    const res = await post()
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.code).toBe('SIGNUP_UNAVAILABLE')
    expect(body.error).toContain('e-mail e senha desligado')
    expect(mocks.dbConnect).not.toHaveBeenCalled()
    expect(mocks.exists).not.toHaveBeenCalled()
  })

  it('a tela de cadastro (e o "Criar conta" da entrada) fica indisponível', async () => {
    await expect(isPasswordSignupAvailable()).resolves.toBe(false)
  })
})
