import { NextResponse, type NextRequest } from "next/server"
import { AcaoAuditoria, logAuditAction } from "@/lib/db"
import { authErrorResponse, isAuthorizationError, requirePermission } from "@/lib/auth/server"
import { logApiError, logger } from "@/lib/logger"
import { CronJobRunError, runJobNow } from "@/features/integrations/scheduler/cron-scheduler"
import { INTEGRATION_AUDIT_ENTITY } from "@/features/integrations/services/integration-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
/** Cobre o timeout de 10 min das rotinas HTTP (Fluid Compute no plano Pro da Vercel). */
export const maxDuration = 800

type Params = { params: Promise<{ id: string; jobId: string }> }

/**
 * POST /api/integrations/crons/jobs/[jobId]/run — "Executar agora".
 *
 * Executa a rotina SALVA imediatamente, sem alterar a próxima execução agendada. Exige
 * `integrations.crons.run`. 404: rotina não salva; 409: já em execução. Falha da própria
 * rotina responde 200 com `ok: false` (o resultado também fica gravado no estado da rotina).
 */
export async function POST(_request: NextRequest, { params }: Params) {
    const { id, jobId } = await params
    if (id !== "crons") {
        return NextResponse.json({ success: false, error: "Integração sem rotinas" }, { status: 404 })
    }
    try {
        const ctx = await requirePermission("integrations.crons.run")
        const result = await runJobNow(jobId)

        await logAuditAction({
            userId: ctx.userId,
            authId: ctx.authId,
            entidade: INTEGRATION_AUDIT_ENTITY,
            entidadeId: "crons",
            acao: AcaoAuditoria.ATUALIZAR,
            dadosNovos: {
                execucaoManual: jobId,
                resultado: result.ok ? "ok" : "erro",
                mensagem: result.message.slice(0, 500),
                duracaoMs: result.durationMs,
            },
        })
        logger.info({ jobId, ok: result.ok, durationMs: result.durationMs, authId: ctx.authId }, "[scheduler] Rotina executada manualmente")

        return NextResponse.json({ success: true, data: result })
    } catch (error) {
        if (isAuthorizationError(error)) return authErrorResponse(error, "api")
        if (error instanceof CronJobRunError) {
            return NextResponse.json({ success: false, error: error.message }, { status: error.status })
        }
        logApiError({ route: "/api/integrations/[id]/jobs/[jobId]/run", method: "POST", error })
        return NextResponse.json({ success: false, error: "Erro ao executar a rotina" }, { status: 500 })
    }
}
