import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { getAuthContext } from "@/lib/auth/server"
import { runWithAgentPrincipal } from "@/lib/auth/token-principal-store"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { GUIDE_LIMITS, HIGHLIGHT_AUDIT_ENTITY } from "@/features/guides/constants"
import { checkHighlight, screenSnapshot } from "@/features/guides/services/screen-highlight"
import type { HighlightAction, ScreenContext } from "@/features/guides/types"
import { fail, json, ownTool, principalOf, scopedAuthFor, type TurnIdentity, type TurnTool } from "./turn-tools"

/**
 * Ferramentas da TELA da pessoa (ZC-24), só no assistente: consultar a tela aberta (título, elementos visíveis e passo
 * do guia; sob demanda desde a ZC-91, a tela não vai mais no contexto das conversas) e destacar elementos. O destaque
 * sai como linha `client-action` no stream do turno (o navegador realça, sem bloquear a tela).
 * A permissão de cada elemento é relida a cada chamada pelo perfil da empresa aberta.
 */

async function currentAuth(identity: TurnIdentity): Promise<AuthContext> {
    const auth = await getAuthContext()
    return scopedAuthFor(auth, identity.companySlug).catch(() => auth)
}

export function screenToolsFor(
    settings: Pick<AssistantFeatureSettings, "disabledTools" | "confirmationOverrides">,
    identity: TurnIdentity,
    tela: ScreenContext | null,
    onAction: (action: HighlightAction) => void,
): TurnTool[] {
    const tools = [
        ownTool("tela_consultar", settings.confirmationOverrides, z.object({}), async () => {
            const auth = await currentAuth(identity)
            return json(screenSnapshot(tela, auth.canAny))
        }),
        ownTool(
            "tela_destacar",
            settings.confirmationOverrides,
            z.object({
                alvos: z.array(z.string().trim().min(1).max(120)).min(1).max(GUIDE_LIMITS.alvos).describe("Ids dos elementos visíveis da tela (devolvidos por tela_consultar), na ordem do realce"),
                legenda: z.string().trim().min(1).max(GUIDE_LIMITS.legenda).describe("Legenda curta em primeira pessoa, ex.: \"É aqui: Cadastro da empresa\""),
            }),
            async (input) => {
                const auth = await currentAuth(identity)
                const alvos = Array.isArray(input.alvos) ? input.alvos.map(String) : []
                const check = checkHighlight(tela, alvos, String(input.legenda ?? ""), auth.canAny)
                if (!check.ok) return fail(check.code, check.motivo)
                await runWithAgentPrincipal(principalOf(identity, "tela_destacar"), () =>
                    recordAudit({
                        companyId: identity.companyId,
                        userId: identity.userId,
                        authId: identity.authId,
                        entidade: HIGHLIGHT_AUDIT_ENTITY,
                        entidadeId: check.rota,
                        acao: "DESTACAR",
                        depois: { rota: check.rota, alvos: check.action.alvos, legenda: check.action.legenda },
                    }),
                )
                onAction(check.action)
                return json({ destacado: true, alvos: check.action.alvos, instrucao: "O destaque já está na tela da pessoa; diga em uma frase onde olhar." })
            },
        ),
    ]
    const disabled = new Set(settings.disabledTools)
    return tools.filter((tool) => !disabled.has(tool.name))
}
