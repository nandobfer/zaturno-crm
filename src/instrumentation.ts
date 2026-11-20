/**
 * Instrumentation do Next.js — executa uma vez quando o servidor inicia.
 *
 * Docker (processo Node persistente, `output: "standalone"`): inicia o agendador interno das
 * rotinas (Administração › Integrações › Crons) com tick a cada minuto.
 *
 * Vercel: timers não persistem entre requisições. O Vercel Cron (`vercel.json`, `* * * * *`)
 * chama `/api/routines/scheduler-tick`, que executa o MESMO motor. Nada é agendado aqui.
 *
 * Disparo e agendamento de campanhas NÃO usam este agendador.
 */
export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs") return

    const { isVercelRuntime } = await import("@/lib/integrations/runtime")
    if (isVercelRuntime()) {
        const { logger } = await import("@/lib/logger")
        logger.info("[scheduler] Vercel detectada: agendamento externo via Vercel Cron (/api/routines/scheduler-tick)")
        return
    }

    const { startCronScheduler } = await import("@/features/integrations/scheduler/cron-scheduler")
    startCronScheduler()
}
