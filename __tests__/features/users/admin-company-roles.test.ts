import { describe, expect, it, vi } from 'vitest'
import { toRoleLike } from '@nandobfer/perfix'

const { ROLES } = vi.hoisted(() => ({
  ROLES: { global: 'a00000000000000000000005', daEmpresaA: 'c00000000000000000000001' },
}))

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/access', async () => {
  const { makeRoleRow } = await import('../../helpers/auth')
  const { IDS } = await import('../../helpers/auth')
  return {
    getRolesByIds: async (ids: string[]) =>
      ids.map((id) => ({ ...toRoleLike(makeRoleRow('vendedor', { _id: id })), companyId: id === ROLES.daEmpresaA ? IDS.companyA : null })),
  }
})

import { resolveRoles } from '@/features/users/services/user-admin-service'
import { buildAuthContext } from '@/lib/auth/context'
import { IDS, makeUser } from '../../helpers/auth'

const admin = buildAuthContext(makeUser(['admin'], []))

describe('Administração e perfis da empresa (ZC-26, D1)', () => {
  it('perfil da empresa nunca entra como perfil GLOBAL (400 INVALID_ROLES)', async () => {
    await expect(resolveRoles(admin, [ROLES.daEmpresaA], [])).rejects.toMatchObject({ status: 400, code: 'INVALID_ROLES' })
    await expect(resolveRoles(admin, [ROLES.global], [])).resolves.toEqual([ROLES.global])
  })

  it('no vínculo, aceita o perfil da PRÓPRIA empresa e recusa o de outra', async () => {
    await expect(resolveRoles(admin, [ROLES.daEmpresaA], [], IDS.companyA)).resolves.toEqual([ROLES.daEmpresaA])
    await expect(resolveRoles(admin, [ROLES.daEmpresaA], [], IDS.companyB)).rejects.toMatchObject({ code: 'INVALID_ROLES' })
  })
})
