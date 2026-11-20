import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { archiveMemory } from "@/features/clients/services/memory-service"

/** DELETE /api/{slug}/clients/{id}/memories/{memoryId} — arquiva (desfazível por restore). */
export const DELETE = withCompanyRoute<{ id: string; memoryId: string }>(
    async ({ ctx, params }) => ok(await archiveMemory(ctx, params.id, params.memoryId)),
    { permission: "clients.memories" },
)
