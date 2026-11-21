import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ register: vi.fn() }))

vi.mock('@/features/auth/services/account-signup', () => ({ registerAccountWithCompany: mocks.register, errorMetadata: () => ({}) }))
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/register/route'
import { DomainError } from '@/lib/auth/company-route'

const post = (body: unknown) => POST(new NextRequest('http://crm.test/api/auth/register', { method: 'POST', body: JSON.stringify(body) }))
const valid = { empresa: { nome: 'Acme', slug: 'Acme' }, nome: 'Ana Souza', email: 'ANA@x.com', senha: 'S3nhaForte!', confirmarSenha: 'S3nhaForte!', aceiteTermos: true, versaoTermos: 1 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.register.mockResolvedValue({ id: 'p1', email: 'ana@x.com', companyId: 'c1', slug: 'acme' })
})

describe('POST /api/auth/register (autocadastro, público)', () => {
  it('201 com o e-mail e o slug normalizados (ZC-11: empresa e conta juntas)', async () => {
    const res = await post(valid)
    expect(res.status).toBe(201)
    await expect(res.json()).resolves.toEqual({ success: true, data: { id: 'p1', email: 'ana@x.com', companyId: 'c1', slug: 'acme' } })
    expect(mocks.register).toHaveBeenCalledWith(expect.objectContaining({ email: 'ana@x.com', empresa: { nome: 'Acme', slug: 'acme' } }))
  })

  it('ZC-11: 400 sem a empresa, com slug inválido ou reservado (nada é criado)', async () => {
    const { empresa: _omit, ...semEmpresa } = valid
    void _omit
    expect((await post(semEmpresa)).status).toBe(400)
    expect((await post({ ...valid, empresa: { nome: 'Acme', slug: 'a' } })).status).toBe(400)
    const reservado = await post({ ...valid, empresa: { nome: 'Acme', slug: 'inicio' } })
    expect(reservado.status).toBe(400)
    expect(JSON.stringify(await reservado.json())).toContain('Este identificador é reservado pelo sistema')
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('ZC-9: 400 sem o aceite dos termos (nada é criado)', async () => {
    const res = await post({ ...valid, aceiteTermos: false })
    expect(res.status).toBe(400)
    expect(JSON.stringify(await res.json())).toContain('Aceite os termos de uso e a política de privacidade para criar a conta.')
    expect((await post({ ...valid, versaoTermos: undefined })).status).toBe(400)
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('400 quando a senha é curta ou não confere (nada é criado)', async () => {
    const curta = await post({ ...valid, senha: '1234567', confirmarSenha: '1234567' })
    expect(curta.status).toBe(400)
    const diferente = await post({ ...valid, confirmarSenha: 'Outra' })
    expect(diferente.status).toBe(400)
    expect(JSON.stringify(await diferente.json())).toContain('As senhas não conferem.')
    expect(mocks.register).not.toHaveBeenCalled()
  })

  it('409 e-mail ou slug já usados; 503 cadastro indisponível; erro inesperado vira 500 genérico', async () => {
    mocks.register.mockRejectedValueOnce(new DomainError(409, 'Já existe uma conta com este e-mail.', 'EMAIL_TAKEN'))
    expect((await post(valid)).status).toBe(409)
    mocks.register.mockRejectedValueOnce(new DomainError(409, 'Este identificador já está em uso por outra empresa', 'SLUG_TAKEN'))
    const slug = await post(valid)
    expect(slug.status).toBe(409)
    await expect(slug.json()).resolves.toMatchObject({ code: 'SLUG_TAKEN' })
    mocks.register.mockRejectedValueOnce(new DomainError(503, 'Cadastro indisponível', 'SIGNUP_UNAVAILABLE'))
    const unavailable = await post(valid)
    expect(unavailable.status).toBe(503)
    await expect(unavailable.json()).resolves.toMatchObject({ code: 'SIGNUP_UNAVAILABLE' })
    mocks.register.mockRejectedValueOnce(new Error('mongo fora'))
    const boom = await post(valid)
    expect(boom.status).toBe(500)
    expect(JSON.stringify(await boom.json())).not.toContain('mongo')
  })
})
