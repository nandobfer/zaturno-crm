import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(readonly status: 401 | 403, message: string) {
      super(message)
    }
  }
  class CronJobRunError extends Error {
    constructor(message: string, readonly status: 404 | 409) {
      super(message)
    }
  }
  return {
    AuthorizationError,
    CronJobRunError,
    requirePermission: vi.fn(),
    runJobNow: vi.fn(),
    logAuditAction: vi.fn(),
  }
})

vi.mock('@/lib/auth/server', () => ({
  requirePermission: mocks.requirePermission,
  isAuthorizationError: (e: unknown) => e instanceof mocks.AuthorizationError,
  authErrorResponse: (e: InstanceType<typeof mocks.AuthorizationError>) =>
    Response.json({ success: false, error: e.message }, { status: e.status }),
}))
vi.mock('@/lib/db', () => ({ logAuditAction: mocks.logAuditAction, AcaoAuditoria: { ATUALIZAR: 'ATUALIZAR' } }))
vi.mock('@/features/integrations/scheduler/cron-scheduler', () => ({
  runJobNow: mocks.runJobNow,
  CronJobRunError: mocks.CronJobRunError,
}))
vi.mock('@/features/integrations/services/integration-service', () => ({ INTEGRATION_AUDIT_ENTITY: 'Integracao' }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { POST } from '@/app/api/integrations/[id]/jobs/[jobId]/run/route'

const call = (id = 'crons', jobId = 'cancel') =>
  POST(new NextRequest(`http://x/api/integrations/${id}/jobs/${jobId}/run`, { method: 'POST' }), {
    params: Promise.resolve({ id, jobId }),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requirePermission.mockResolvedValue({ userId: 'u1', authId: 'c1', can: () => true })
})

describe('POST /api/integrations/crons/jobs/[jobId]/run — "Executar agora" (issue #604)', () => {
  it('exige integrations.crons.run (não .edit), executa e audita', async () => {
    mocks.runJobNow.mockResolvedValue({ ok: true, message: 'HTTP 200', durationMs: 42 })
    const res = await call()
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ ok: true, message: 'HTTP 200', durationMs: 42 })
    expect(mocks.requirePermission).toHaveBeenCalledWith('integrations.crons.run')
    expect(mocks.runJobNow).toHaveBeenCalledWith('cancel')
    const audit = mocks.logAuditAction.mock.calls[0][0]
    expect(audit).toMatchObject({ entidade: 'Integracao', entidadeId: 'crons', authId: 'c1' })
    expect(audit.dadosNovos).toMatchObject({ execucaoManual: 'cancel', resultado: 'ok', duracaoMs: 42 })
  })

  it('403 sem a permissão: não executa', async () => {
    mocks.requirePermission.mockRejectedValue(new mocks.AuthorizationError(403, 'Acesso restrito'))
    expect((await call()).status).toBe(403)
    expect(mocks.runJobNow).not.toHaveBeenCalled()
  })

  it('rotina já em execução: 409 com a mensagem do agendador', async () => {
    mocks.runJobNow.mockRejectedValue(new mocks.CronJobRunError('A rotina "Cancelar" já está em execução.', 409))
    const res = await call()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/já está em execução/)
    expect(mocks.logAuditAction).not.toHaveBeenCalled()
  })

  it('falha da rotina é auditada como erro e responde 200 com ok:false', async () => {
    mocks.runJobNow.mockResolvedValue({ ok: false, message: 'HTTP 500', durationMs: 10 })
    const res = await call()
    expect(res.status).toBe(200)
    expect(mocks.logAuditAction.mock.calls[0][0].dadosNovos.resultado).toBe('erro')
  })

  it('outra integração: 404', async () => {
    expect((await call('smtp')).status).toBe(404)
    expect(mocks.requirePermission).not.toHaveBeenCalled()
  })
})
