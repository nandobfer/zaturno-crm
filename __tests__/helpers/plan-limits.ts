import { vi } from "vitest"

/**
 * Limites do plano (ZC-12) neutros para os testes que não tratam deles: tudo cabe no plano. Uso:
 * `vi.mock("@/features/company-plan/services/plan-limits", () => planLimitsMock())`.
 * `PlanLimitError` é a classe real (os fluxos usam `instanceof`).
 */
export async function planLimitsMock() {
    const actual = await vi.importActual<typeof import("@/features/company-plan/services/plan-limits")>("@/features/company-plan/services/plan-limits")
    return {
        ...actual,
        assertCanAdd: vi.fn(async () => undefined),
        assertUsersFit: vi.fn(async () => undefined),
        assertQuotaAvailable: vi.fn(async () => undefined),
        consumeQuota: vi.fn(async (companyId: string) => ({ companyId, items: [] })),
        releaseQuota: vi.fn(async () => undefined),
        notifyTotalChanged: vi.fn(),
    }
}

/** Plano inicial de empresa nova sem tocar no banco. */
export async function companyPlanServiceMock() {
    const actual = await vi.importActual<typeof import("@/features/company-plan/services/company-plan-service")>("@/features/company-plan/services/company-plan-service")
    return {
        ...actual,
        initialCompanyPlan: vi.fn(async () => ({ escolhidoId: null, cobranca: "mensal", vigenteId: "plano-padrao", desde: new Date("2026-11-22T12:00:00Z"), descontinuado: null })),
    }
}

/** Limites do plano nas campanhas (ZC-12) neutros: o disparo cabe no plano. */
export function campaignPlanQuotaMock() {
    return {
        campaignRecipientsCount: vi.fn(async () => 0),
        assertCampaignFitsPlan: vi.fn(async () => undefined),
        consumeCampaignDispatch: vi.fn(async () => null),
    }
}

/** Todo limite do plano bloqueando: prova que um fluxo NUNCA passa pelos limites (ex.: primeiro usuário da empresa). */
export async function planLimitsBlockingMock() {
    const actual = await vi.importActual<typeof import("@/features/company-plan/services/plan-limits")>("@/features/company-plan/services/plan-limits")
    const block = vi.fn(async () => {
        throw new actual.PlanLimitError({ feature: "usuarios", plano: "Lua", limite: 0, necessario: 1, saldo: 0 }, false)
    })
    return { ...actual, assertCanAdd: block, assertUsersFit: block, assertQuotaAvailable: block, consumeQuota: block, notifyTotalChanged: vi.fn() }
}
