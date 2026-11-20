import { describe, expect, it } from 'vitest'
import { userInputSchema } from '@/features/users/schemas'

describe('vínculos do usuário', () => {
  const base = { nome: 'Ana', email: 'ANA@exemplo.com ', telefone: '(44) 99999-8888', ativo: true, cargos: [] }

  it('recusa empresa repetida nos vínculos', () => {
    const link = { companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', filiais: [], regionais: [] }
    expect(userInputSchema.safeParse({ ...base, empresas: [link, link] }).error?.issues[0].message).toBe('Empresa repetida nos vínculos')
  })

  it('normaliza o e-mail e aceita usuário sem filial', () => {
    const parsed = userInputSchema.parse({ ...base, empresas: [{ companyId: 'aaaaaaaaaaaaaaaaaaaaaaaa', filiais: [], regionais: [] }] })
    expect(parsed.email).toBe('ana@exemplo.com')
  })
})

describe('celular do usuário', () => {
  const base = { nome: 'Ana', email: 'ana@exemplo.com', ativo: true, cargos: [], empresas: [] }

  it('é obrigatório e sai em E.164 só com dígitos', () => {
    expect(userInputSchema.parse({ ...base, telefone: '(44) 99999-8888' }).telefone).toBe('5544999998888')
    expect(userInputSchema.safeParse({ ...base, telefone: '' }).error?.issues[0].message).toBe('Informe o celular')
  })

  it('recusa telefone fixo e DDD inválido (não recebe SMS nem WhatsApp)', () => {
    expect(userInputSchema.safeParse({ ...base, telefone: '(44) 3222-1111' }).error?.issues[0].message).toBe('Informe um celular com DDD (WhatsApp)')
    expect(userInputSchema.safeParse({ ...base, telefone: '(00) 99999-8888' }).success).toBe(false)
  })
})
