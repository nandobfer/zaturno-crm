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
 *
 * Os `import()` ficam DENTRO do `if` de `NEXT_RUNTIME`: o build com Webpack também compila este arquivo para o
 * runtime edge e só descarta o bloco morto. Com `return` antecipado, ele segue os imports de módulos Node
 * (sharp, nodemailer) e falha com "Can't resolve 'child_process'".
 */
export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        // A central de integrações (registro, banco, cofre, auditoria e realtime) fica pronta antes de tudo.
        await import("@/lib/integrations/runtime")
        const { isVercelRuntime } = await import("@/lib/integrations/platform")
        if (isVercelRuntime()) {
            const { logger } = await import("@/lib/logger")
            logger.info("[scheduler] Vercel detectada: agendamento externo via Vercel Cron (/api/routines/scheduler-tick e /api/routines/campaign-dispatch-tick)")
            return
        }

        const { isTelemetryProduction } = await import("@/lib/analytics/production")
        if (isTelemetryProduction()) {
            const { startPrometheus } = await import("@/lib/analytics/prometheus")
            startPrometheus()
        }

        const { startCronScheduler } = await import("@nandobfer/integracoes/server")
        const { logger } = await import("@/lib/logger")
        void import("@/features/marketing/reconciliation/job")
            .then(({ recoverAtBoot }) => recoverAtBoot())
            .catch(() => logger.error("[marketing] Falha ao liberar as reservas no início. A rotina de Marketing tentará novamente."))
        startCronScheduler()

        const { startCampaignDispatchClock } = await import("@/features/campaigns/dispatch/clock")
        startCampaignDispatchClock()
    }
}
