import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { restoreMemory } from "@/features/clients/services/memory-service"

/** POST /api/{slug}/clients/{id}/memories/{memoryId}/restore — desfaz o arquivamento. */
export const POST = withCompanyRoute<{ id: string; memoryId: string }>(
    async ({ ctx, params }) => ok(await restoreMemory(ctx, params.id, params.memoryId)),
    { permission: "clients.memories" },
)
