import { afterEach, describe, expect, it, vi } from "vitest"
import { Types } from "mongoose"
import { companyCtx } from "../../helpers/auth"
import { MarketingConversionDelivery as Delivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingGoogleRequest as Request, type IMarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { FACTORY_POLICY as policy } from "@/features/marketing/utils/expiration"
import { newGoogleState } from "@/features/marketing/google-ads/services/enqueue"
import { retryDelivery, attemptVersion } from "@/features/marketing/google-ads/services/delivery-service"
import { acceptItems, closeRequest, settle } from "@/features/marketing/google-ads/services/outcomes"
import { newMarker } from "@/features/marketing/conversions/marker"
import { Metrics, runtime } from "@/lib/analytics/metrics"
import { measureRecovery } from "@/features/marketing/dashboard/recovery-metrics"
import { interpretSend, toOutcome } from "@/features/marketing/conversions/destinations/meta/outcome"

const mocks = vi.hoisted(() => ({ evaluate: vi.fn(), schedule: vi.fn() }))
vi.mock("@/lib/db", () => ({ dbConnect: vi.fn() }))
vi.mock("@/lib/db/transaction", () => ({ inTransaction: (fn: () => unknown) => fn() }))
vi.mock("@/lib/audit/record", () => ({ recordAudit: vi.fn() }))
vi.mock("@/lib/after-response", () => ({ runAfterResponse: mocks.schedule }))
vi.mock("@/features/marketing/google-ads/services/processor", () => ({ processOne: vi.fn() }))
vi.mock("@/features/marketing/google-ads/services/evaluate", () => ({ evaluateGoogle: mocks.evaluate }))
vi.mock("@/features/marketing/google-ads/services/context", () => ({ googleContext: async () => ({ policy }) }))
vi.mock("@/features/marketing/services/policy-service", () => ({ getRetentionPolicy: async () => policy, ATTEMPT_PATHS: {}, CONVERSION_PATHS: {} }))
vi.mock("@/features/marketing/conversions/services/conversion-simulator", () => ({ recordAttempt: vi.fn() }))
const now = new Date("2026-12-28T09:00Z"),
    companyId = new Types.ObjectId("aaaaaaaaaaaaaaaaaaaaaaaa"),
    conversionId = new Types.ObjectId(),
    _id = new Types.ObjectId()
function delivery() {
    return {
        _id,
        companyId,
        conversionId,
        revisao: 1,
        modo: "transmissao",
        situacao: "bloqueado",
        impedimentos: [],
        marketing: { ...newMarker(now), estado: "feito" },
        google: newGoogleState("conta", "acao"),
        conversao: { _id: conversionId, companyId, revisao: 1, vigente: true },
    } as unknown as IMarketingConversionDelivery
}
const chain = (data: unknown) =>
    ({
        sort() {
            return this
        },
        lean: async () => data,
    }) as never
afterEach(() => {
    vi.restoreAllMocks()
    delete runtime.zaturnoMetrics
})
describe("Recuperação de envios", () => {
    it("exclui conexão recusada mesmo após esgotamento e mede a recusa da Meta", async () => {
        runtime.zaturnoMetrics = new Metrics()
        const row = { ...delivery(), google: null, conexaoId: new Types.ObjectId() }
        const update = vi.spyOn(Delivery, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never)
        const network = toOutcome(interpretSend({ ok: false, falha: "rede", esperarMs: null }))
        await measureRecovery(row, "pendente", network)
        await measureRecovery(row, "falha", network)
        expect(update).not.toHaveBeenCalled()
        await measureRecovery(row, "falha", toOutcome(interpretSend({ ok: false, falha: "recusado", esperarMs: null })))
        expect(update).toHaveBeenCalledOnce()
        expect(runtime.zaturnoMetrics.render()).toContain('zaturno_ads_painel_total{resultado="elegivel"} 1\n')
    })
    it("após reconexão permite repetir antes do primeiro lote e preserva as guardas do destino", async () => {
        const row = delivery()
        const ctx = { ...companyCtx(["diretoria"]), can: () => true, scopedFilter: async () => ({}) }
        vi.spyOn(Delivery, "aggregate").mockResolvedValue([row])
        vi.spyOn(Delivery, "find").mockReturnValue(chain([row]))
        vi.spyOn(Request, "find").mockReturnValue(chain([]))
        vi.spyOn(MarketingConversionAttempt, "find").mockReturnValue(chain([]))
        vi.spyOn(MarketingGoogleMapping, "find").mockReturnValue(chain([]))
        vi.spyOn(MarketingConversion, "distinct").mockResolvedValue([])
        const update = vi.spyOn(Delivery, "updateOne").mockResolvedValue({ matchedCount: 1 } as never)
        const mapping = { _id: new Types.ObjectId(), contaId: "conta", acaoId: "acao" }
        mocks.evaluate.mockResolvedValue({ resultado: { tipo: "pronto", mapping, destino: {contaId:"conta",acaoId:"acao"}, configuracao: 2 } })
        const retry = () => retryDelivery(ctx, String(_id), { confirmarIncerto: false, tentativa: attemptVersion(row) }, now)
        await retry()
        expect(mocks.schedule).toHaveBeenCalledOnce()
        for (const extra of [
            { contaId: "outra" },
            { acaoId: "outra" },
            { mapeamentoId: new Types.ObjectId() },
            { mapeamentoId: mapping._id, configuracao: 1 },
        ]) {
            row.google = newGoogleState("conta", "acao", extra)
            await expect(retry()).rejects.toThrow("Confira a tentativa")
        }
        expect(update).toHaveBeenCalledOnce()
    })
    it("só mede a recusa recuperável e seu aceite uma vez, excluindo erro interno e pós-aceite", async () => {
        runtime.zaturnoMetrics = new Metrics()
        const row = delivery()
        const request = { _id: new Types.ObjectId(), companyId, em: now, itens: [{ deliveryId: _id, posicao: 0 }], aceitoEm: now } as IMarketingGoogleRequest
        vi.spyOn(Delivery, "findOneAndUpdate").mockReturnValue(chain(row))
        vi.spyOn(Delivery, "find").mockReturnValue(chain([row]))
        vi.spyOn(Request, "updateOne").mockResolvedValue({ matchedCount: 1 } as never)
        vi.spyOn(MarketingConversion, "findOne").mockReturnValue(chain(null))
        const update = vi.spyOn(Delivery, "updateOne")
        await settle(row, {}, { situacao: "falha" }, policy, now)
        await settle(row, {}, { situacao: "falha" }, policy, now, "processamento")
        expect(update).not.toHaveBeenCalled()
        row.google!.requestId = request._id
        row.situacao = "enviado"
        for (const modifiedCount of [1, 0, 1, 0]) update.mockResolvedValueOnce({ modifiedCount } as never)
        for (let i = 0; i < 2; i++) await closeRequest(request, "rejeitada", [{ delivery: row, result: { situacao: "falha" } }], policy, now)
        expect(update).toHaveBeenCalledWith(expect.objectContaining({ falhaElegivel: { $ne: true }, aceiteConfirmado: { $ne: true } }), {
            $set: { falhaElegivel: true },
        })
        for (let i = 0; i < 2; i++) await acceptItems(request, policy)
        expect(update).toHaveBeenCalledWith(expect.objectContaining({ falhaElegivel: true, recuperada: { $ne: true } }), { $set: { recuperada: true } })
        for (const label of ["elegivel", "recuperada"]) expect(runtime.zaturnoMetrics.render()).toContain(`zaturno_ads_painel_total{resultado="${label}"} 1\n`)
    })
})
