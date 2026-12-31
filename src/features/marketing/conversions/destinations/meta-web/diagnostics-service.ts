import type { CompanyContext } from "@/lib/auth/context"
import { assertMarketing } from "../../../services/access"
import { diagnose } from "../meta/diagnostics"
import type { MetaDiagnosticsDto } from "../meta-whatsapp/types"
import { findConnection } from "./connection-service"
import { webGuided } from "./guidance"

export async function getDiagnostics(ctx: CompanyContext, id: string, now = new Date()): Promise<MetaDiagnosticsDto> {
    assertMarketing(ctx, "marketing.view")
    return diagnose(ctx, await findConnection(ctx.companyId, id), webGuided, now)
}
