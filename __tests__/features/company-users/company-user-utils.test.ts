import { describe, expect, it } from 'vitest'
import { stepAfterLookup } from '@/features/company-users/components/CompanyUserInviteDialog'
import { filterCompanyUsers, rowBlockReason } from '@/features/company-users/utils/company-user-filters'
import { companySlugOfPath } from '@/features/users/hooks/useCurrentUser'
import type { CompanyUserDto } from '@/features/company-users/types'

const lookup = { existe: true, nome: 'Ana', jaVinculado: false, gerenciavel: true, id: null }

describe('convite por e-mail: passo depois da busca', () => {
  it('inexistente → cadastro; já vinculado → editar; acima → bloqueado; existente → vincular', () => {
    expect(stepAfterLookup('a@x.com', { ...lookup, existe: false }).kind).toBe('new')
    expect(stepAfterLookup('a@x.com', { ...lookup, jaVinculado: true, id: 'u1' }).kind).toBe('linked')
    expect(stepAfterLookup('a@x.com', { ...lookup, gerenciavel: false }).kind).toBe('blocked')
    expect(stepAfterLookup('a@x.com', lookup).kind).toBe('existing')
  })
})

describe('lista de usuários da empresa', () => {
  it('ações bloqueadas para o próprio usuário e para quem está acima', () => {
    expect(rowBlockReason({ id: 'me', gerenciavel: true }, 'me')).toMatch(/próprio vínculo/)
    expect(rowBlockReason({ id: 'u1', gerenciavel: false }, 'me')).toMatch(/acima/)
    expect(rowBlockReason({ id: 'u1', gerenciavel: true }, 'me')).toBeUndefined()
  })

  it('busca por nome ou e-mail, sem acento', () => {
    const users = [{ nome: 'João', email: 'joao@x.com' }, { nome: 'Bia', email: 'bia@x.com' }] as CompanyUserDto[]
    expect(filterCompanyUsers(users, { search: 'joao' }).map((u) => u.nome)).toEqual(['João'])
    expect(filterCompanyUsers(users, { search: '' })).toHaveLength(2)
  })
})

describe('permissões do navegador por empresa', () => {
  it('o slug da empresa vem do 1º segmento; rotas da plataforma (reservadas) não são empresa', () => {
    expect(companySlugOfPath('/acme/usuarios')).toBe('acme')
    expect(companySlugOfPath('/administracao/cursos/acme')).toBeNull()
    expect(companySlugOfPath('/inicio')).toBeNull()
    expect(companySlugOfPath('/')).toBeNull()
  })
})
