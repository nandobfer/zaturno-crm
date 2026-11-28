/**
 * GET/POST /api/routines/scheduler-tick
 *
 * Um tick do agendador de rotinas disparado de fora do processo. Na Vercel, o Vercel Cron
 * (`vercel.json`, `* * * * *`) chama esta rota a cada minuto, substituindo o `setInterval` do
 * `instrumentation.ts` (que não persiste em funções serverless). Mesmo motor nos dois modos.
 *
 * O Vercel Cron é apenas o relógio: rotinas, horários e liga/desliga continuam em
 * Administração › Integrações › Crons, e o lease no Mongo garante no máximo uma execução.
 * Campanhas nunca são rotinas deste agendador.
 *
 * Autenticação: `Authorization: Bearer <CRON_SECRET do ambiente OU cron secret da integração>`.
 */

import { NextResponse, type NextRequest } from "next/server"
import { registerBuiltInJobs, runSchedulerTick } from "@nandobfer/integracoes/server"
import "@/lib/integrations/runtime"
import { verifySchedulerTickToken } from "@/features/routines/utils/cron-auth"
import { logger } from "@/lib/logger"

export const dynamic = "force-dynamic"
/** Máximo do Fluid Compute no plano Pro; cobre o timeout de 10 min das rotinas HTTP. */
export const maxDuration = 800

async function handleTick(req: NextRequest) {
    if (!(await verifySchedulerTickToken(req))) {
        return NextResponse.json({ success: false, error: "Não autorizado" }, { status: 401 })
    }

    try {
        registerBuiltInJobs()
        const tick = await runSchedulerTick()
        return NextResponse.json({
            success: true,
            executed: tick.executed,
            ...(tick.skipped ? { skipped: tick.skipped } : {}),
        })
    } catch (error) {
        logger.error({ err: error }, "[scheduler-tick] Falha no tick do agendador")
        return NextResponse.json({ success: false, error: "Erro ao executar o tick do agendador" }, { status: 500 })
    }
}

export async function GET(req: NextRequest) {
    return handleTick(req)
}

export async function POST(req: NextRequest) {
    return handleTick(req)
}
