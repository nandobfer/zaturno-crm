import { describe, expect, it } from 'vitest'
import { catalog, WILDCARD } from '@/lib/permissions/catalog'
import { BOOTSTRAP_ROLES, getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'
import { enforceScopeDependencies, missingScopeDependencies, scopes } from '@/lib/permissions/scopes'

describe('catálogo de permissões do CRM', () => {
  it('todo grant dos cargos iniciais existe no catálogo', () => {
    for (const role of BOOTSTRAP_ROLES) {
      for (const grant of role.grants) {
        const known = grant === WILDCARD || catalog.isKnownKey(grant) || catalog.nodes.has(grant)
        expect(known, `${role.slug}: ${grant}`).toBe(true)
      }
      for (const scope of role.escopos) expect(scopes.isKnownScope(scope)).toBe(true)
    }
  })

  it('cargos iniciais: Admin * sem escopo (todas as empresas); demais restritos por empresa', () => {
    const bySlug = Object.fromEntries(BOOTSTRAP_ROLES.map((role) => [role.slug, role]))
    expect(getBootstrapRolePermissions('admin')).toEqual([WILDCARD])
    expect(bySlug.admin!.escopos).toEqual([])
    expect(bySlug.vendedor!.escopos).toEqual(['empresa', 'filial', 'carteira'])
    expect(bySlug.gerente!.escopos).toEqual(['empresa', 'filial'])
    expect(bySlug.diretoria!.escopos).toEqual(['empresa'])
    expect(bySlug.supervisor!.escopos).toEqual(['empresa', 'filial'])
  })

  it('atribuir e transferir conversas: Gerente, Supervisor e Diretoria (Admin pelo *); Vendedor não', () => {
    expect(catalog.isKnownKey('conversations.assign')).toBe(true)
    for (const slug of ['gerente', 'supervisor', 'diretoria']) expect(getBootstrapRolePermissions(slug), slug).toContain('conversations.assign')
    expect(getBootstrapRolePermissions('vendedor')).not.toContain('conversations.assign')
    // O Supervisor fica entre o Gerente e o Vendedor na hierarquia inicial.
    const order = BOOTSTRAP_ROLES.map((role) => role.slug)
    expect(order.indexOf('supervisor')).toBe(order.indexOf('gerente') + 1)
    expect(getBootstrapRolePermissions('supervisor')).toEqual(
      expect.arrayContaining(['conversations.view', 'conversations.bolsao', 'conversations.reply', 'conversations.take', 'conversations.send_template', 'funnel.view', 'funnel.move', 'clients.view', 'quotes.view', 'dashboard.view', 'dashboard.team', 'campaigns.view', 'products.view', 'offers.view']),
    )
    expect(getBootstrapRolePermissions('supervisor')).not.toContain('campaigns.edit')
  })

  it('resetar a conversa do contato (ZC-42): chave sensível, só o Administrador (pelo *); o Gerente mantém as demais do Atendimento', () => {
    expect(catalog.isKnownKey('conversations.reset')).toBe(true)
    expect(catalog.getSensitiveKeys(['conversations.reset'])).toEqual(['conversations.reset'])
    for (const role of BOOTSTRAP_ROLES.filter((item) => item.slug !== 'admin')) {
      expect(getBootstrapRolePermissions(role.slug), role.slug).not.toContain('conversations.reset')
    }
    expect(getBootstrapRolePermissions('gerente')).toEqual(
      expect.arrayContaining(['conversations.view', 'conversations.reply', 'conversations.reply_others', 'conversations.take', 'conversations.bolsao', 'conversations.assign', 'conversations.send_template', 'conversations.opt_out', 'conversations.contact_memories']),
    )
  })

  it('"Ver o Bolsão" (issue #50): Gerente, Supervisor e Diretoria de fábrica; Vendedor de fábrica sem (liberável por perfil)', () => {
    expect(catalog.isKnownKey('conversations.bolsao')).toBe(true)
    for (const slug of ['gerente', 'supervisor', 'diretoria']) expect(getBootstrapRolePermissions(slug), slug).toContain('conversations.bolsao')
    expect(getBootstrapRolePermissions('vendedor')).not.toContain('conversations.bolsao')
  })

  it('canal WhatsApp: número/templates da empresa, ações de disparo e integração Meta no catálogo', () => {
    for (const key of ['settings.whatsapp.view', 'settings.whatsapp.edit', 'settings.whatsapp.templates', 'campaigns.dispatch', 'campaigns.abort', 'integrations.meta.view', 'integrations.meta.edit', 'integrations.meta.explore']) {
      expect(catalog.isKnownKey(key)).toBe(true)
    }
  })

  it('nenhum cargo inicial restringe filial sem restringir empresa', () => {
    for (const role of BOOTSTRAP_ROLES) expect(missingScopeDependencies(role.escopos)).toEqual([])
  })

  it('dependência de escopos: filial exige empresa; remover empresa leva filial junto', () => {
    expect(missingScopeDependencies(['filial', 'carteira'])).toEqual(['filial'])
    expect(missingScopeDependencies(['empresa', 'filial'])).toEqual([])
    expect(enforceScopeDependencies(['filial', 'carteira'])).toEqual(['carteira'])
    expect(enforceScopeDependencies(['carteira', 'empresa', 'filial'])).toEqual(['empresa', 'filial', 'carteira'])
  })

  it('não existem permissões view_all: "ver tudo" é não restringir escopo', () => {
    expect(catalog.keys.some((key) => key.endsWith('view_all'))).toBe(false)
  })

  it('recursos da empresa declaram os escopos aplicáveis', () => {
    expect(catalog.scopesFor('funnel.view')).toEqual(['filial', 'carteira'])
    expect(catalog.scopesFor('offers.view')).toEqual(['filial'])
    expect(catalog.scopesFor('roles.edit')).toEqual([])
  })

  it('criar e importar leads: funnel.create (Gerente e Vendedor) e funnel.import sensível (só Gerente)', () => {
    expect(catalog.isKnownKey('funnel.create')).toBe(true)
    expect(catalog.getSensitiveKeys(['funnel.import'])).toEqual(['funnel.import'])
    expect(getBootstrapRolePermissions('gerente')).toEqual(expect.arrayContaining(['funnel.create', 'funnel.import']))
    expect(getBootstrapRolePermissions('vendedor')).toContain('funnel.create')
    expect(getBootstrapRolePermissions('vendedor')).not.toContain('funnel.import')
    expect(getBootstrapRolePermissions('diretoria')).not.toContain('funnel.create')
  })

  it('produtos e ofertas: produtos sem escopo; ofertas por filial; editar só pelo Admin no bootstrap; importar é sensível', () => {
    expect(catalog.scopesFor('products.view')).toEqual([])
    expect(catalog.scopesFor('offers.edit')).toEqual(['filial'])
    expect(catalog.getSensitiveKeys(['products.import', 'offers.import', 'products.edit', 'offers.edit'])).toEqual(['products.import', 'offers.import'])
    expect(catalog.getSensitiveKeys(['settings.products.view', 'settings.products.manage'])).toEqual(['settings.products.manage'])
    for (const slug of ['diretoria', 'gerente', 'vendedor']) {
      expect(getBootstrapRolePermissions(slug)).toEqual(expect.arrayContaining(['products.view', 'offers.view']))
      expect(getBootstrapRolePermissions(slug)).not.toContain('products.edit')
      expect(getBootstrapRolePermissions(slug)).not.toContain('offers.edit')
    }
  })

  it('Vendedor não recebe permissões sensíveis', () => {
    expect(catalog.getSensitiveKeys(getBootstrapRolePermissions('vendedor'))).toEqual([])
  })
})
