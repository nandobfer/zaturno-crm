import { describe, expect, it } from 'vitest'
import {
  missingPermissionDependencies,
  reconcilePermissionDependencies,
  togglePermissionWithDependencies,
  withPermissionDependencies,
} from '@/lib/permissions/dependencies'
import { getBootstrapRolePermissions } from '@/lib/permissions/bootstrap-roles'

describe('dependências entre permissões', () => {
  it('ligar "Responder conversas assumidas por outra pessoa" liga "Responder conversas"', () => {
    const next = togglePermissionWithDependencies(new Set(['conversations.view']), 'conversations.reply_others', true)
    expect([...next].sort()).toEqual(['conversations.reply', 'conversations.reply_others', 'conversations.view'])
  })

  it('desligar "Responder conversas" desliga a dependente', () => {
    const next = togglePermissionWithDependencies(new Set(['conversations.reply', 'conversations.reply_others']), 'conversations.reply', false)
    expect([...next]).toEqual([])
  })

  it('a árvore devolve a seleção inteira: reconcilia o que foi ligado e o que foi desligado', () => {
    const before = new Set(['conversations.view'])
    expect(reconcilePermissionDependencies(before, new Set([...before, 'conversations.reply_others'])).has('conversations.reply')).toBe(true)
    const full = new Set(['conversations.view', 'conversations.reply', 'conversations.reply_others'])
    const without = new Set(['conversations.view', 'conversations.reply_others'])
    expect([...reconcilePermissionDependencies(full, without)]).toEqual(['conversations.view'])
  })

  it('o servidor completa os requisitos ao gravar e aponta os ausentes', () => {
    expect(missingPermissionDependencies(['conversations.reply_others'])).toEqual(['conversations.reply'])
    expect(withPermissionDependencies(['conversations.reply_others'])).toEqual(['conversations.reply_others', 'conversations.reply'])
    expect(withPermissionDependencies(['conversations.view'])).toEqual(['conversations.view'])
  })

  it('perfis iniciais: ligada em Diretoria, Gerente e Supervisor; desligada no Vendedor', () => {
    for (const slug of ['diretoria', 'gerente', 'supervisor']) {
      const perms = getBootstrapRolePermissions(slug)
      expect(perms, slug).toContain('conversations.reply_others')
      expect(missingPermissionDependencies(perms), slug).toEqual([])
    }
    expect(getBootstrapRolePermissions('vendedor')).not.toContain('conversations.reply_others')
  })
})

describe('ignorar alertas em lote (#287)', () => {
  it('ligar o lote liga "Marcar alertas como resolvidos e ignorar alertas"; desligar o requisito desliga o lote', () => {
    expect(withPermissionDependencies(['alerts.bulk_ignore'])).toEqual(['alerts.bulk_ignore', 'alerts.resolve'])
    expect([...togglePermissionWithDependencies(new Set(['alerts.resolve', 'alerts.bulk_ignore']), 'alerts.resolve', false)]).toEqual([])
  })

  it('perfis iniciais: só o Gerente tem o lote (Admin pelo *); os demais seguem vendo e ignorando um a um', () => {
    expect(getBootstrapRolePermissions('gerente')).toEqual(expect.arrayContaining(['alerts.view', 'alerts.resolve', 'alerts.bulk_ignore']))
    expect(missingPermissionDependencies(getBootstrapRolePermissions('gerente'))).toEqual([])
    for (const slug of ['diretoria', 'supervisor', 'vendedor']) {
      const perms = getBootstrapRolePermissions(slug)
      expect(perms, slug).toEqual(expect.arrayContaining(['alerts.view', 'alerts.resolve']))
      expect(perms, slug).not.toContain('alerts.bulk_ignore')
    }
  })
})
