import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn() }))

vi.mock('@/lib/db/models/AuditLog', () => ({ AuditLog: { create: mocks.create } }))

import { recordAudit } from '@/lib/audit/record'
import { runWithViewAs } from '@/lib/auth/view-as-store'

const base = { companyId: null, userId: 'admin-1', entidade: 'Lead', entidadeId: 'l1', acao: 'MOVER' as const }
const marker = { tipo: 'usuario' as const, alvoId: 'u2', alvoNome: 'Ana' }

beforeEach(() => vi.clearAllMocks())

describe('auditoria durante "visualizar como"', () => {
  it('grava o usuário real e o marcador da simulação da requisição', async () => {
    await runWithViewAs(marker, () => recordAudit(base))
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'admin-1', simulacao: marker }))
  })

  it('fora da simulação não grava marcador', async () => {
    await recordAudit(base)
    expect(mocks.create.mock.calls[0]![0]).not.toHaveProperty('simulacao')
  })

  it('marcador explícito nulo (eventos da própria simulação) não duplica', async () => {
    await runWithViewAs(marker, () => recordAudit({ ...base, simulacao: null }))
    expect(mocks.create.mock.calls[0]![0]).not.toHaveProperty('simulacao')
  })
})
