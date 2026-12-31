import { beforeEach, describe, expect, it, vi } from "vitest"
import { Types } from "mongoose"
import { interrupt, reconcileWeekly } from "@/features/marketing/reconciliation/job"

const db = vi.hoisted(() => ({
    cron: vi.fn(),
    clock: vi.fn(),
    error: vi.fn(),
    metric: vi.fn(),
    release: vi.fn(),
    reserve: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    leads: vi.fn(),
    publish: vi.fn(),
    audit: vi.fn(),
    facts: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ dbConnect: vi.fn() }))
vi.mock("@/lib/db/models/Company", () => ({ Company: { exists: async () => true } }))
vi.mock("@/lib/db/models/Lead", () => ({ Lead: { find: db.leads } }))
vi.mock("@/lib/db/models/MarketingReconciliation", () => ({
    MarketingReconciliation: {
        updateMany: db.release,
        updateOne: db.save,
        findOneAndUpdate: db.reserve,
        find: db.find,
        deleteMany: vi.fn(),
        exists: async () => true,
    },
}))
vi.mock("@/lib/logger", () => ({ logger: { error: db.error } }))
vi.mock("@/lib/integrations/runtime", () => ({}))
vi.mock("@/lib/integrations/platform", () => ({ isVercelRuntime: () => false }))
vi.mock("@/lib/analytics/production", () => ({ isTelemetryProduction: () => false }))
vi.mock("@/lib/analytics/metrics", () => ({ observeDashboard: db.metric }))
vi.mock("@nandobfer/integracoes/server", () => ({ startCronScheduler: db.cron }))
vi.mock("@/features/campaigns/dispatch/clock", () => ({ startCampaignDispatchClock: db.clock }))
vi.mock("@/lib/audit/record", () => ({ recordAudit: db.audit }))
vi.mock("@/features/marketing/services/events", () => ({ publishMarketingUpdated: db.publish }))
vi.mock("@/features/marketing/conversions/services/availability", () => ({ marketingAvailability: async () => ({}) }))
vi.mock("@/features/marketing/services/policy-service", () => ({ getRetentionPolicy: async () => ({ versao: 1, revisoes: [] }) }))
vi.mock("@/features/marketing/dashboard/query", () => ({ catalog: async () => ({ windows: new Map() }), batchFacts: db.facts }))

const companyId = new Types.ObjectId()
const _id = new Types.ObjectId()
const cursor = new Types.ObjectId()
const now = new Date("2026-12-28T09:00Z")
const run = { companyId, _id, cursor, semana: new Date("2026-12-21T03:00Z"), corte: now, token: "reserva", leads: 200, vendas: 1, resultados: [] }
function chain(data: unknown) {
    return {
        sort() {
            return this
        },
        limit() {
            return this
        },
        lean: async () => data,
    }
}
beforeEach(() => {
    vi.clearAllMocks()
    db.release.mockResolvedValue({ modifiedCount: 1 })
    db.find.mockReturnValue(chain([{ companyId, _id }]))
    db.reserve.mockReturnValue(chain({ ...run }))
    db.save.mockResolvedValue({ matchedCount: 1 })
    db.leads.mockReturnValue(chain([{ _id: new Types.ObjectId() }]))
    db.facts.mockResolvedValue({ facts: [], deliveries: [], quotes: [], proofs: new Map() })
})
describe("Reconciliação semanal", () => {
    it("preserva a observação de segunda quando o aceite chega entre lotes e a coleta termina na terça", async () => {
        vi.useFakeTimers()
        try {
            vi.setSystemTime(now)
            const tuesday = new Date(+now + 86400000)
            const acceptedAt = new Date(+now + 3600000)
            const first = new Types.ObjectId()
            const next = new Types.ObjectId()
            db.reserve.mockReturnValueOnce(chain({ ...run, cursor: null, leads: 0, vendas: 0, resultados: [] }))
            db.leads.mockReturnValueOnce(chain(Array.from({ length: 200 }, () => ({ _id: new Types.ObjectId() }))))
            db.facts.mockImplementation(async (_company, _leads, observed: Date) => {
                const id = observed < acceptedAt ? first : next
                vi.advanceTimersByTime(26000)
                return {
                    facts: [{ _id: id, acontecimento: "venda", vigente: true, revisao: 1, impedimentos: [] }],
                    deliveries: [{ _id: id, conversionId: id, revisao: 1, modo: "transmissao", conexaoId: cursor, impedimentos: [] }],
                    quotes: [],
                    proofs: new Map([[String(id), { transmitido: true, aceito: observed >= acceptedAt }]]),
                }
            })
            await reconcileWeekly(true, now)
            const partial = db.save.mock.calls[0][1].$set
            expect(partial).toMatchObject({ estado: "pendente", inicio: now, resultados: [{ aceitos: 0 }] })
            vi.setSystemTime(tuesday)
            db.reserve.mockReturnValueOnce(chain({ ...run, ...partial, token: "retomada" }))
            await reconcileWeekly(true, tuesday)
            expect(db.save.mock.calls[1][1].$set).toMatchObject({
                inicio: now, corte: new Date(+tuesday + 26000), estado: "parcial",
                resultados: [{ registros: 2, aceitos: 1, diferencas: { "Sem confirmação de recebimento": 1 } }],
            })
        } finally {
            vi.useRealTimers()
        }
    })
    it("grava avisos do processamento do Google e divergência do Pixel na conferência", async () => {
        const base = { conversionId: _id, modo: "transmissao", revisao: 1, impedimentos: [] }
        db.reserve.mockReturnValueOnce(chain({ ...run, resultados: [] }))
        db.facts.mockResolvedValueOnce({
            facts: [{ _id, acontecimento: "venda", vigente: true, revisao: 1, impedimentos: [] }],
            quotes: [],
            deliveries: [
                { ...base, _id, situacao: "processado_avisos", google: { avisos: ["campo_ignorado"], configuracao: 1 } },
                { ...base, _id: cursor, situacao: "aceito", conexaoId: cursor, chavePixel: "divergente" },
            ],
            proofs: new Map([_id, cursor].map((id) => [String(id), { transmitido: true, aceito: true, processado: id === _id }])),
        })
        await reconcileWeekly(true, now)
        expect(db.save.mock.calls[0][1].$set.resultados).toMatchObject([
            { processados: 1, diferencas: { "O Google ignorou uma informação opcional deste acontecimento.": 1 } },
            { aceitos: 1, diferencas: { "O evento ou conjunto de dados do Pixel diverge do envio.": 1 } },
        ])
    })
    it("reinício interrompe e solta até as reservas ainda válidas", async () => {
        await interrupt(now, true)
        expect(db.release).toHaveBeenCalledWith(
            { estado: "executando" },
            {
                $set: {
                    estado: "interrompida",
                    token: null,
                    ate: null,
                    motivo: "Interrompida por reinício do servidor",
                    fim: now,
                },
            },
        )
    })
    it("retoma do cursor e só publica depois da gravação condicional", async () => {
        await reconcileWeekly(true, now)
        expect(db.reserve).toHaveBeenCalledWith(expect.objectContaining({ companyId, _id, token: null }), expect.anything(), expect.anything())
        expect(db.leads).toHaveBeenCalledWith(expect.objectContaining({ companyId, _id: { $gt: cursor } }), expect.anything())
        expect(db.save).toHaveBeenCalledWith(
            { companyId, _id, token: "reserva", estado: "executando" },
            { $set: expect.objectContaining({ estado: "parcial", motivo: expect.stringContaining("Sem transmissão"), leads: 201, vendas: 1, token: null }) },
        )
        expect(db.metric).toHaveBeenCalledWith("ads_reconciliacao", "parcial", expect.any(Number))
        expect(db.publish).toHaveBeenCalledWith(String(companyId))
        expect(db.audit.mock.invocationCallOrder[0]).toBeLessThan(db.publish.mock.invocationCallOrder[0])
    })
    it("distingue semana vazia de avaliação local e bloqueio antes da transmissão", async () => {
        db.reserve.mockReturnValueOnce(chain({ ...run, leads: 0, vendas: 0 }))
        db.leads.mockReturnValueOnce(chain([]))
        await reconcileWeekly(true, now)
        expect(db.save.mock.calls[0][1].$set).toMatchObject({ estado: "completa", motivo: null })
        for (const modo of ["simulacao", "transmissao"]) {
            db.reserve.mockReturnValueOnce(chain({ ...run, resultados: [] }))
            db.facts.mockResolvedValueOnce({
                facts: [{ _id, acontecimento: "venda", vigente: true, revisao: 1, impedimentos: [] }],
                quotes: [],
                proofs: new Map(),
                deliveries: modo === "simulacao" ? [] : [{ conversionId: _id, modo, conexaoId: cursor, revisao: 1, situacao: "bloqueado", impedimentos: [] }],
            })
            await reconcileWeekly(true, now)
            expect(db.save.mock.calls.at(-1)![1].$set).toMatchObject({ estado: "parcial", motivo: expect.stringContaining("Sem transmissão") })
        }
    })
    it("falha ao liberar reservas não impede os relógios e a rotina tenta novamente", async () => {
        vi.stubEnv("NEXT_RUNTIME", "nodejs")
        try {
            db.release.mockRejectedValueOnce(new Error("indisponível"))
            await (await import("@/instrumentation")).register()
            expect(db.cron).toHaveBeenCalledOnce()
            expect(db.clock).toHaveBeenCalledOnce()
            await vi.waitFor(() => expect(db.error).toHaveBeenCalledOnce())
            await reconcileWeekly(true, now)
            expect(db.release.mock.calls[1][0]).toEqual({ estado: "executando" })
        } finally {
            vi.unstubAllEnvs()
        }
    })
    it("a avaliação local do mesmo marco não invalida uma transmissão processada", async () => {
        db.reserve.mockReturnValueOnce(chain({ ...run, leads: 0, vendas: 0, resultados: [] }))
        const base = { conversionId: _id, revisao: 1, impedimentos: [] }
        db.facts.mockResolvedValueOnce({
            facts: [{ _id, acontecimento: "criacao_lead", vigente: true, revisao: 1 }],
            quotes: [],
            deliveries: [
                { ...base, modo: "simulacao", situacao: "simulado" },
                { ...base, _id: cursor, modo: "transmissao", situacao: "processado", google: { mapeamentoId: companyId, configuracao: 1 } },
            ],
            proofs: new Map([[String(cursor), { transmitido: true, aceito: true, processado: true }]]),
        })
        await reconcileWeekly(true, now)
        expect(db.save.mock.calls[0][1].$set).toMatchObject({ estado: "completa", motivo: null })
    })
    it("uma reserva perdida ou invalidada pela privacidade não publica resultados", async () => {
        db.reserve.mockReturnValueOnce(chain(null))
        await reconcileWeekly(true, now)
        expect(db.leads).not.toHaveBeenCalled()
        db.save.mockResolvedValueOnce({ matchedCount: 0 })
        await reconcileWeekly(true, now)
        expect(db.publish).not.toHaveBeenCalled()
    })
    it("propaga falha e libera a execução sem marcar sucesso", async () => {
        db.facts.mockRejectedValueOnce(new Error("falha"))
        await expect(reconcileWeekly(true, now)).rejects.toThrow("Falha em 1")
        expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ companyId, token: "reserva" }), {
            $set: expect.objectContaining({ estado: "erro", token: null, ate: null }),
        })
        expect(db.publish).not.toHaveBeenCalled()
    })
})
