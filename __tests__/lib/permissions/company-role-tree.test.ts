import { describe, expect, it } from 'vitest'
import { isPermissionLeaf, type PermissionNodeDef } from '@nandobfer/perfix'
import {
  companyRoleTree,
  forbiddenCompanyKeys,
  hiddenCompanyRoleKeys,
  isCompanyGrantableKey,
  stripCompanyForbiddenKeys,
} from '@/lib/permissions/company-role-tree'

const leaves = (nodes: readonly PermissionNodeDef[]): string[] => nodes.flatMap((node) => (isPermissionLeaf(node) ? [node.key] : leaves(node.children)))

describe('árvore de permissões dos perfis da empresa (ZC-26)', () => {
  it('nunca mostra Administração nem Integrações — nem para quem tem `*`', () => {
    for (const tree of [companyRoleTree(), companyRoleTree(new Set(['*']))]) {
      expect(tree.map((module) => module.id)).not.toContain('administracao')
      expect(tree.map((module) => module.id)).not.toContain('integracoes')
      expect(leaves(tree)).not.toContain('roles.edit')
      expect(leaves(tree)).not.toContain('integrations.ai.edit')
      expect(leaves(tree)).toContain('company.roles.edit')
    }
  })

  it('ao criar/editar, esconde as chaves que quem edita não tem e poda os grupos vazios', () => {
    const tree = companyRoleTree(new Set(['funnel.view', 'funnel.move']))
    expect(leaves(tree).sort()).toEqual(['funnel.move', 'funnel.view'])
    expect(tree.map((module) => module.id)).toEqual(['funil'])
  })

  it('chaves ocultas do perfil (P3) são as concedíveis que quem edita não tem', () => {
    expect(hiddenCompanyRoleKeys(['funnel.view', 'clients.view', 'roles.edit'], new Set(['funnel.view']))).toEqual(['clients.view'])
    expect(hiddenCompanyRoleKeys(['funnel.view', 'clients.view'], new Set(['*']))).toEqual([])
  })

  it('perfil da empresa não guarda `*` nem chaves de módulo proibido', () => {
    expect(isCompanyGrantableKey('funnel.view')).toBe(true)
    expect(isCompanyGrantableKey('users.edit')).toBe(false)
    expect(isCompanyGrantableKey('*')).toBe(false)
    expect(forbiddenCompanyKeys(['funnel.view', 'roles.view', '*'])).toEqual(['roles.view', '*'])
    expect(stripCompanyForbiddenKeys(['funnel.view', 'integrations.meta.view', '*'])).toEqual(['funnel.view'])
  })
})
