import { withAuthRoute } from "@/lib/auth/route"
import { ok, validationError } from "@/lib/api/responses"
import { storageUsageQuerySchema } from "@/features/storage/usage"
import { getStorageUsage } from "@/features/storage/server/usage"

/** GET /api/storage/usage?from&to — consumo do Storage S3 (aba Consumo da integração). Sessão interna. */
export const GET = withAuthRoute(
    async ({ req }) => {
        const parsed = storageUsageQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await getStorageUsage(parsed.data))
    },
    { permission: "integrations.storage_s3.view" },
)
