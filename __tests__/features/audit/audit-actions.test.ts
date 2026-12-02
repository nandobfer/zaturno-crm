import { describe, expect, it } from 'vitest'
import { ACOES_AUDITORIA } from '@/lib/db/models/AuditLog'
import { ACTION_TAG_COLOR, AUDIT_ACTIONS } from '@/features/audit/constants'

/** Ações da trilha: a cópia do navegador acompanha o enum do model, e cada ação tem a cor do chip. */
describe('ações da auditoria', () => {
  it('a cópia client-safe é igual ao enum do model', () => {
    expect([...AUDIT_ACTIONS]).toEqual([...ACOES_AUDITORIA])
  })

  it('aceita as ações do convite e da confirmação de cadastro (módulo Autenticação, lib v0.22.0)', () => {
    for (const acao of ['ENVIAR_CONVITE', 'ACEITAR_CONVITE', 'ENVIAR_CONFIRMACAO_CADASTRO'] as const) {
      expect(ACOES_AUDITORIA).toContain(acao)
      expect(ACTION_TAG_COLOR[acao]).toBeTruthy()
    }
  })
})
