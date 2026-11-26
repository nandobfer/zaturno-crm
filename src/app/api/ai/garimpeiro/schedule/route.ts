import { z } from "zod"
import { DomainError, parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ok } from "@/lib/api/responses"
import { GARIMPEIRO_JOB_ID } from "@/features/garimpeiro/constants"
import { scheduleSchema } from "@/features/integrations/schemas/integration.schema"
import { getCronJob, IntegrationUpdateError, updateCronJob } from "@/features/integrations/services/integration-service"
import { AI_FEATURE_UPDATED_EVENT } from "@/features/ai/constants"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"

const bodySchema = z.object({ schedule: scheduleSchema, enabled: z.boolean() })

/**
 * GET /api/ai/garimpeiro/schedule — a rotina do Agente Garimpeiro nos Crons (agendamento, interruptor e estado). É a
 * MESMA rotina da tela de Crons: as duas telas leem e gravam o mesmo registro.
 */
export const GET = withAuthRoute(async () => ok(await getCronJob(GARIMPEIRO_JOB_ID)), { permission: "integrations.ai.view" })

/** PUT — troca o agendamento e o interruptor da rotina (auditado pela integração Crons; desligar vale nas duas telas). */
export const PUT = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, bodySchema)
        if (!body.ok) return body.response
        try {
            const result = await updateCronJob(GARIMPEIRO_JOB_ID, body.data, auth)
            await publishToChannels([integrationChannel("ai")], AI_FEATURE_UPDATED_EVENT, { feature: "garimpeiro" })
            return ok(result)
        } catch (error) {
            if (error instanceof IntegrationUpdateError) throw new DomainError(error.status, error.message, "CRON_JOB_INVALID")
            throw error
        }
    },
    { permission: "integrations.ai.edit" },
)
