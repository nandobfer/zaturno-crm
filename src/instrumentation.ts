/**
 * Instrumentation do Next.js — executa uma vez quando o servidor inicia.
 *
 * Docker (processo Node persistente, `output: "standalone"`): inicia o agendador interno das
 * rotinas (Administração › Integrações › Crons) com tick a cada minuto.
 *
 * Vercel: timers não persistem entre requisições. O Vercel Cron (`vercel.json`, `* * * * *`)
 * chama `/api/routines/scheduler-tick`, que executa o MESMO motor. Nada é agendado aqui.
 *
 * Disparo de campanhas: motor próprio (`features/campaigns/dispatch`), fora do agendador de rotinas —
 * `setInterval` de 5 s aqui no Docker; na Vercel, Vercel Cron em `/api/routines/campaign-dispatch-tick`.
 */
export async function register() {
    if (process.env.NEXT_RUNTIME !== "nodejs") return

    const { isVercelRuntime } = await import("@/lib/integrations/runtime")
    if (isVercelRuntime()) {
        const { logger } = await import("@/lib/logger")
        logger.info("[scheduler] Vercel detectada: agendamento externo via Vercel Cron (/api/routines/scheduler-tick e /api/routines/campaign-dispatch-tick)")
        return
    }

    const { startCronScheduler } = await import("@/features/integrations/scheduler/cron-scheduler")
    startCronScheduler()

    const { startCampaignDispatchClock } = await import("@/features/campaigns/dispatch/clock")
    startCampaignDispatchClock()
}
