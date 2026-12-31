import { beforeEach, describe, it, expect, vi } from "vitest"
import { NextRequest } from "next/server"
import { Types } from "mongoose"
import { companyCtx } from "../../helpers/auth"
import { AuthorizationError } from "@/lib/auth/errors"
import { GET } from "@/app/api/[slug]/marketing/dashboard/route"
import { GET as list } from "@/app/api/[slug]/marketing/dashboard/leads/route"
import { GET as diagnostics } from "@/app/api/[slug]/marketing/diagnostics/route"
import { Lead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import { Branch } from "@/lib/db/models/Branch"
import { Region } from "@/lib/db/models/Region"
import { Contact } from "@/lib/db/models/Contact"
import { Client } from "@/lib/db/models/Client"
import { Appointment } from "@/lib/db/models/Appointment"
import { FunnelColumn } from "@/lib/db/models/FunnelColumn"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingReconciliation } from "@/lib/db/models/MarketingReconciliation"
import { history } from "@/features/marketing/reconciliation/query"
import { dashboardSchema } from "@/features/marketing/dashboard/schemas"
import { query as dashboard } from "@/features/marketing/dashboard/query"
import { marketingRule } from "@/features/alerts/rules/marketing"
import { Alert } from "@/lib/db/models/Alert"
const mocks = vi.hoisted(() => ({ company: vi.fn(), availability: vi.fn() }))
vi.mock("@/lib/auth/server", () => ({ requireCompany: mocks.company }))
vi.mock("@/lib/db", () => ({ dbConnect: vi.fn() }))
vi.mock("@/features/marketing/services/settings-service", () => ({ loadMarketingSettings: async () => ({}) }))
vi.mock("@/features/marketing/services/policy-service", async () => ({
    ...(await vi.importActual<object>("@/features/marketing/services/policy-service")),
    getRetentionPolicy: async () => (await import("@/features/marketing/utils/expiration")).FACTORY_POLICY,
}))
vi.mock("@/features/marketing/conversions/services/availability", () => ({ marketingAvailability: mocks.availability }))
vi.mock("@/features/marketing/conversions/services/event-definition-service", () => ({ listEvents: async () => ({ eventos: [] }) }))
vi.mock("@/features/users/services/company-members", () => ({ memberNames: async () => new Map() }))
const call = (handler = GET, query = "") =>
    handler(new NextRequest("http://x/api/acme/marketing/dashboard" + query), { params: Promise.resolve({ slug: "acme" }) })
const allow = (...keys: string[]) =>
    mocks.company.mockResolvedValue({
        ...companyCtx(["diretoria"]),
        can: (k: string) => keys.includes(k),
        scopedFilter: async (k: string) => ({ responsavelId: k }),
    })
const companyId = new Types.ObjectId("aaaaaaaaaaaaaaaaaaaaaaaa"),
    leadId = new Types.ObjectId(),
    conversionId = new Types.ObjectId(),
    quoteId = new Types.ObjectId(),
    now = new Date()
function rows(data: unknown[]) {
    return {
        skip() {
            return this
        },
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
    vi.restoreAllMocks()
    allow("marketing.view", "funnel.view", "quotes.view")
    mocks.availability.mockResolvedValue({ ativadoEm: now, finalidades: ["atribuicao"] })
    for (const m of [
        Branch,
        Region,
        Client,
        Contact,
        FunnelColumn,
        MarketingGoogleMapping,
        MarketingMetaWebConnection,
        MarketingMetaWhatsAppConnection,
        MarketingConversionAttempt,
        MarketingGoogleRequest,
    ])
        vi.spyOn(m as unknown as typeof Branch, "find").mockReturnValue(rows([]) as never)
    vi.spyOn(Lead, "find").mockReturnValue(rows([{ _id: leadId, createdAt: now, companyId, etapa: "convertido" }]) as never)
    vi.spyOn(Lead, "distinct").mockResolvedValue([leadId] as never)
    vi.spyOn(Appointment, "distinct").mockResolvedValue([] as never)
    vi.spyOn(Quote, "find").mockReturnValue(rows([{ _id: quoteId, leadId, total: 80, moeda: "BRL" }]) as never)
    vi.spyOn(MarketingConversion, "find").mockReturnValue(
        rows([
            { _id: conversionId, leadId, quoteId, acontecimento: "venda", eventos: [], vigente: true, revisao: 1, ocorridaEm: now, impedimentos: [] },
        ]) as never,
    )
    vi.spyOn(MarketingConversionDelivery, "find").mockReturnValue(
        rows(
            [{ google: { mapeamentoId: new Types.ObjectId() } }, { conexaoId: new Types.ObjectId() }].map((extra) => ({
                ...extra,
                _id: new Types.ObjectId(),
                companyId,
                conversionId,
                marketing: { estado: "feito" },
                modo: "transmissao",
                situacao: "aceito",
                revisao: 1,
                impedimentos: [],
            })),
        ) as never,
    )
    vi.spyOn(MarketingInteraction, "find").mockReturnValue(
        rows(
            ["Primeira", "Última"].map((nome, i) => ({
                _id: new Types.ObjectId(),
                leadId,
                ocorridaEm: new Date(+now - 100 + i),
                natureza: "aquisicao",
                classificacao: "campanha_site",
                campanha: { nome },
            })),
        ) as never,
    )
})
describe("Rotas do painel", () => {
    it("às 10h compara só entradas até as 10h de ontem e omite variações de vendas", async () => {
        const clock = new Date("2026-12-29T13:00:00Z")
        vi.mocked(Lead.find).mockReturnValue(
            rows(
                ["29T12", "28T12", "28T21"].map((s, i) => ({
                    _id: i ? new Types.ObjectId() : leadId,
                    companyId,
                    createdAt: new Date(`2026-12-${s}:00:00Z`),
                    etapa: "convertido",
                })),
            ) as never,
        )
        const result = await dashboard(await mocks.company(), dashboardSchema.parse({ periodo: "hoje" }), "dashboard", clock)
        expect(result.anterior).toEqual({ leads: 1 })
        expect(result.totais.vendas).toBe(1)
    })
    it.each(["erro", "interrompida"])("expõe o fim da tentativa em %s sem concluir a coleta", async (estado) => {
        const inicio = new Date("2026-12-28T09:00Z")
        const fim = new Date("2026-12-28T09:12Z")
        const run = { _id: leadId, semana: new Date("2026-12-21T03:00Z"), inicio, fim, estado, versao: 2 }
        vi.spyOn(MarketingReconciliation, "find").mockReturnValue(rows([run]) as never)
        vi.spyOn(MarketingReconciliation, "countDocuments").mockResolvedValue(1)
        vi.spyOn(MarketingReconciliation, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never)
        const ctx = await mocks.company()
        ctx.scope = async () => ({ allowed: true, dimensions: {} })
        const { items } = await history(ctx, dashboardSchema.parse({}), undefined, fim)
        expect(items[0]).toMatchObject({ estado, fimTentativa: fim.toISOString(), conclusao: undefined, coletaFim: undefined })
    })
    it("separa intervalo de coleta, conclusão e recálculo após aceite tardio", async () => {
        const corte = new Date("2026-12-28T09:00Z"),
            clock = new Date("2026-12-29T09:00Z")
        const saved = {
            _id: leadId,
            semana: new Date("2026-12-21T03:00Z"),
            inicio: new Date(+corte - 60000),
            fim: new Date(+corte + 1000),
            versao: 2,
            corte,
            estado: "parcial",
            leads: 50,
            vendas: 4,
            resultados: [{ destino: "google", etapa: "Venda", aceitos: 0, diferencas: { "Sem confirmação de recebimento": 1 } }],
        }
        vi.spyOn(MarketingReconciliation, "find").mockReturnValue(rows([saved]) as never)
        vi.spyOn(MarketingReconciliation, "countDocuments").mockResolvedValue(1)
        vi.spyOn(MarketingReconciliation, "updateMany").mockResolvedValue({ modifiedCount: 0 } as never)
        const ctx = await mocks.company()
        ctx.scope = async () => ({ allowed: true, dimensions: {} })
        const read = () => history(ctx, dashboardSchema.parse({}), String(leadId), clock)
        expect(await read()).toMatchObject({
            origem: "coleta",
            atualizado: undefined,
            items: [{ coletaInicio: saved.inicio.toISOString(), coletaFim: corte.toISOString(), conclusao: saved.fim.toISOString() }],
            situacao: "parcial",
            leads: 50,
            resultados: [expect.objectContaining({ aceitos: 0 })],
        })
        expect(Lead.find).not.toHaveBeenCalled()
        ctx.scope = async () => ({ allowed: true, dimensions: { carteira: { kind: "values" } } })
        const current = await read()
        expect(current).toMatchObject({ origem: "atual", atualizado: clock.toISOString(), leads: 1 })
        expect(current.resultados[0].aceitos).toBe(1)
    })
    it("queda na Meta exige revisão de saída conhecida e igual nas duas semanas", async () => {
        const now = new Date("2026-12-28T09:00Z"),
            conexaoId = new Types.ObjectId()
        mocks.availability.mockResolvedValue({ ativadoEm: new Date("2026-01-01") })
        vi.spyOn(Alert, "find").mockReturnValue(rows([]) as never)
        for (const revision of [2, undefined, 1]) {
            const deliveries = [1, revision].map((revisaoMetaEnviada, i) => ({
                _id: new Types.ObjectId(),
                companyId,
                conversionId: new Types.ObjectId(),
                modo: "transmissao",
                conexaoId,
                revisao: 1,
                revisaoMetaEnviada,
                transmitidaEm: new Date(i ? "2026-12-22" : "2026-12-15"),
                situacao: i ? "falha" : "aceito",
            }))
            vi.mocked(MarketingConversionDelivery.find).mockReturnValue(rows(deliveries) as never)
            vi.mocked(MarketingConversion.find).mockReturnValue(
                rows(deliveries.map((d) => ({ _id: d.conversionId, acontecimento: "venda", revisao: 1 }))) as never,
            )
            expect(
                await marketingRule("marketing_queda")({
                    companyId: String(companyId),
                    now,
                    prazo: 15,
                    config: 1,
                    ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 },
                }),
            ).toHaveLength(revision === 1 ? 1 : 0)
        }
    })
    it("404 da empresa, 403 de cada folha, plano bloqueado e filtro inválido", async () => {
        mocks.company.mockRejectedValueOnce(new AuthorizationError(404))
        expect((await call()).status).toBe(404)
        for (const key of ["marketing.view", "funnel.view"]) {
            allow(key)
            expect((await call()).status).toBe(403)
        }
        allow("marketing.view", "funnel.view")
        mocks.availability.mockResolvedValueOnce({ impedimento: "plano_indisponivel" })
        expect((await call()).status).toBe(409)
        expect((await call(GET, "?page=-1")).status).toBe(400)
        expect(Lead.find).not.toHaveBeenCalled()
    })
    it("duas entregas, uma venda, mesmo recorte e origem escolhida", async () => {
        const result = await (await call()).json()
        expect(result.data?.totais).toMatchObject({ leads: 1, vendas: 1, receita: { BRL: 80 } })
        expect(Lead.find).toHaveBeenCalledWith(
            expect.objectContaining({ $and: [{ responsavelId: "funnel.view" }, { responsavelId: "marketing.view" }, expect.objectContaining({ companyId })] }),
            expect.any(String),
        )
        expect(result.data.campanhas[0].nome).toBe("Primeira")
        expect((await (await call(diagnostics)).json()).data.total).toBe(2)
        allow("marketing.view", "funnel.view")
        const result2 = (await (await call(list, "?indicador=vendas&criterio=ultima")).json()).data
        expect(result2.total).toBe(1)
        expect(result2.leads[0].campanhaNome).toBe("Última")
        expect(JSON.stringify(result2)).not.toContain("BRL")
    })
    it("preserva a venda e omite campanhas sem a finalidade de atribuição", async () => {
        mocks.availability.mockResolvedValueOnce({ ativadoEm: now, finalidades: ["compartilhamento"] })
        const result = (await (await call(list)).json()).data
        expect(result.leads[0]).toMatchObject({ origem: "restrita", campanha: "", vendas: true })
        expect(result.options.campanha).toEqual([])
        expect(MarketingInteraction.find).not.toHaveBeenCalled()
    })
    it("a venda permanece sem evento; sai quando reaberta", async () => {
        vi.mocked(MarketingConversion.find).mockReturnValue(rows([]) as never)
        expect((await (await call()).json()).data.totais.vendas).toBe(1)
        vi.mocked(Lead.find).mockReturnValue(rows([{ _id: leadId, createdAt: now, companyId, etapa: "novo" }]) as never)
        expect((await (await call()).json()).data.totais.vendas).toBe(0)
    })
})
