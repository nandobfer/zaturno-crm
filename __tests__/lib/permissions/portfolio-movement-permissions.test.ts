import { describe, expect, it } from 'vitest'
import { catalog } from '@/lib/permissions/catalog'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { missingPermissionDependencies, withPermissionDependencies } from '@/lib/permissions/dependencies'
import { portfolioMovementGrants } from '@/lib/db/migrations/portfolio-movement'

const SCREEN = ['portfolios.view', 'portfolios.transfer', 'portfolios.coverage', 'portfolios.requests.decide']

describe('permissões da movimentação da carteira (issue #88)', () => {
  it('as folhas novas estão no catálogo e o grupo Carteiras concede as quatro da tela', () => {
    for (const key of [...SCREEN, 'clients.portfolio.request', 'clients.portfolio.request_more', 'settings.portfolio.return']) {
      expect(catalog.resolveGrants([key])).toContain(key)
    }
    expect([...catalog.resolveGrants(['carteiras'])].sort()).toEqual([...SCREEN].sort())
  })

  it('"Pedir para minha carteira" exige "Ver o Bolsão"', () => {
    expect(missingPermissionDependencies(['clients.portfolio.request'])).toEqual(['conversations.bolsao'])
    expect(withPermissionDependencies(['clients.portfolio.request'])).toContain('conversations.bolsao')
  })

  it('bootstrap: Gerente e Diretoria com a tela Carteiras; Vendedor só com "Pedir mais clientes"', () => {
    for (const slug of ['gerente', 'diretoria']) {
      const perms = getBootstrapRolePermissions(slug)
      for (const key of [...SCREEN, 'clients.portfolio.request', 'clients.portfolio.request_more']) expect(perms).toContain(key)
      expect(missingPermissionDependencies(perms)).toEqual([])
    }
    const seller = getBootstrapRolePermissions('vendedor')
    expect(seller).toContain('clients.portfolio.request_more')
    expect(seller).not.toContain('clients.portfolio.request')
    expect(seller).not.toContain('portfolios.view')
    expect(getBootstrapRolePermissions('diretoria')).toContain('settings.portfolio.return')
  })

  it('migração: dá a tela a gerente/diretoria, os pedidos a quem vê a carteira e a configuração a quem edita a aba', () => {
    expect(portfolioMovementGrants({ slug: 'gerente', permissoes: ['clients.portfolio', 'conversations.bolsao'] })).toEqual([...SCREEN, 'clients.portfolio.request_more', 'clients.portfolio.request'])
    expect(portfolioMovementGrants({ slug: 'vendedor', permissoes: ['clients.portfolio'] })).toEqual(['clients.portfolio.request_more'])
    expect(portfolioMovementGrants({ slug: 'custom', permissoes: ['settings.portfolio.edit'] })).toEqual(['settings.portfolio.return'])
    expect(portfolioMovementGrants({ slug: 'admin', permissoes: ['*'] })).toEqual([])
    expect(portfolioMovementGrants({ slug: 'gerente', permissoes: SCREEN })).toEqual([])
  })
})
