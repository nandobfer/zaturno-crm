import { describe, expect, it } from 'vitest'
import { generateTemporaryPassword, hashPassword, TEMPORARY_PASSWORD_LENGTH, verifyPassword } from '@/lib/auth/password'

describe('senha (bcrypt)', () => {
  it('o hash confere com a senha certa e não com outra; nunca guarda a senha em texto', async () => {
    const hash = await hashPassword('S3nhaForte!')
    expect(hash).not.toContain('S3nhaForte!')
    expect(hash).toMatch(/^\$2[aby]\$12\$/)
    await expect(verifyPassword('S3nhaForte!', hash)).resolves.toBe(true)
    await expect(verifyPassword('s3nhaforte!', hash)).resolves.toBe(false)
  })

  it('sem senha ou sem hash (perfil criado pelo Google) nunca confere', async () => {
    await expect(verifyPassword('', '$2b$12$abc')).resolves.toBe(false)
    await expect(verifyPassword('qualquer', null)).resolves.toBe(false)
  })

  it('senha temporária: tamanho fixo, sem caracteres ambíguos e diferente a cada chamada', () => {
    const senhas = new Set(Array.from({ length: 50 }, () => generateTemporaryPassword()))
    expect(senhas.size).toBe(50)
    for (const senha of senhas) {
      expect(senha).toHaveLength(TEMPORARY_PASSWORD_LENGTH)
      expect(senha).not.toMatch(/[0O1lI]/)
    }
  })
})
