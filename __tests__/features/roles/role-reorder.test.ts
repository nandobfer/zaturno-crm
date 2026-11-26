import { describe, expect, it } from 'vitest'
import { nextRoleOrder } from '@/features/roles/utils/role-reorder'

const roles = [{ _id: 'admin' }, { _id: 'diretoria' }, { _id: 'gerente' }, { _id: 'vendedor' }]
const abaixoDoAdmin = (role: { _id: string }) => role._id !== 'admin'

describe('nextRoleOrder (tabela e cards de perfis)', () => {
  it('move o perfil para a posição do destino', () => {
    expect(nextRoleOrder(roles, 'vendedor', 'diretoria', abaixoDoAdmin)).toEqual(['admin', 'vendedor', 'diretoria', 'gerente'])
    expect(nextRoleOrder(roles, 'diretoria', 'vendedor', abaixoDoAdmin)).toEqual(['admin', 'gerente', 'vendedor', 'diretoria'])
  })

  it('soltar no mesmo lugar ou fora da lista não muda nada', () => {
    expect(nextRoleOrder(roles, 'gerente', 'gerente', abaixoDoAdmin)).toBeNull()
    expect(nextRoleOrder(roles, 'gerente', null, abaixoDoAdmin)).toBeNull()
    expect(nextRoleOrder(roles, 'gerente', 'inexistente', abaixoDoAdmin)).toBeNull()
  })

  it('perfil protegido não sai do lugar nem recebe outro por cima', () => {
    expect(nextRoleOrder(roles, 'admin', 'gerente', abaixoDoAdmin)).toBeNull()
    expect(nextRoleOrder(roles, 'vendedor', 'admin', abaixoDoAdmin)).toBeNull()
  })
})
