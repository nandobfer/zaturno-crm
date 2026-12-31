import { describe, it, expect, vi } from "vitest"
import { dashboardSchema, interval, day } from "@/features/marketing/dashboard/schemas"
import { totals, matches } from "@/features/marketing/dashboard/indicators"
import { lastWeek, accumulate } from "@/features/marketing/reconciliation/rules"
import { milestones, retryable } from "@/features/marketing/dashboard/evidence"
import { decline, streak } from "@/features/alerts/rules/marketing"
import { answerFilter } from "@/features/marketing/dashboard/unattended"
import { indicatorsSchema } from "@/features/marketing/schemas"
import { visibleSections, COMPANY_NAV } from "@/features/layout/navigation"
import { MarketingReconciliation } from "@/lib/db/models/MarketingReconciliation"
vi.mock("@/lib/db", () => ({ dbConnect: vi.fn() }))
const access = { qualificados: true, demonstracoes: false, atendimento: true, valores: true }
const sale = { qualificados: true, demonstracoes: null, vendas: true, receita: { moeda: "BRL", valor: 123.45 }, semAtendimento: false, desconhecida: false }
const em = new Date("2026-12-28T03:00Z")
describe("Marketing — painel", () => {
    it("menu exige as duas folhas", () => {
        for (const keys of [[], ["marketing.view"], ["funnel.view"], ["marketing.view", "funnel.view"]])
            expect(
                visibleSections(COMPANY_NAV, (required) => required.some((k) => keys.includes(k)))
                    .flatMap((s) => s.items)
                    .some((i) => i.href === "/marketing"),
            ).toBe(keys.length === 2)
    })
    it("separa moedas e preserva zero, indisponibilidade e base de conversão", () => {
        const rows = [
            sale,
            { ...sale, receita: { moeda: "USD", valor: 0 } },
            { ...sale, vendas: false, receita: undefined, desconhecida: true, semAtendimento: null },
        ]
        expect(totals(rows, access)).toMatchObject({
            leads: 3,
            receita: { BRL: 123.45, USD: 0 },
            vendas: 2,
            conversao: 200 / 3,
            desconhecida: 100 / 3,
            semVisibilidade: 1,
            demonstracoes: null,
        })
        expect(rows.filter((r) => matches(r, "receita"))).toHaveLength(2)
        expect(totals(rows, { ...access, valores: false })).not.toHaveProperty("receita")
        expect(totals([], access)).toMatchObject({ conversao: null, desconhecida: null })
    })
    it("exclui campanha, celular e falha das respostas", () => {
        expect(answerFilter).toMatchObject({ autor: { $in: ["usuario", "agente"] }, enviadaPeloCelular: { $ne: true }, campanhaId: null })
        expect(answerFilter.status.$in).not.toContain("falha")
    })
    it("recusa duplicatas, período invertido e empresa no filtro", () => {
        expect(indicatorsSchema.safeParse({ qualificados: ["a".repeat(24), "a".repeat(24)], demonstracoes: [] }).success).toBe(false)
        expect(dashboardSchema.safeParse({ periodo: "personalizado", inicio: "2026-01-03", fim: "2026-01-02" }).success).toBe(false)
        expect(dashboardSchema.safeParse({ companyId: "x" }).success).toBe(false)
        const r = interval(dashboardSchema.parse({}), em)
        expect(r.end - r.start).toBe(30 * day)
        expect(r.start - r.previous).toBe(30 * day)
    })
    it("vira a semana às 00h de segunda em Brasília e exige índice único", () => {
        expect(+lastWeek(em)).toBe(+em - 7 * day)
        expect(+lastWeek(new Date(+em - 1))).toBe(+em - 14 * day)
        expect(MarketingReconciliation.schema.indexes()).toContainEqual([{ companyId: 1, semana: 1 }, expect.objectContaining({ unique: true })])
    })
    it("não confunde aceite de lote com processamento e atribuição", () => {
        const proof = milestones({ modo: "transmissao", situacao: "falha" } as never, [], { em, aceitoEm: em, estado: "concluida" })
        expect(proof).toMatchObject({ transmitido: true, aceito: true, processado: false, atribuido: false, falhou: false })
        const entry = { etapa: "Venda", plataforma: "Google", destino: "conta", modo: "transmissao", atual: true, situacao: "falha", motivos: [], proof }
        expect(accumulate([], [entry, { ...entry, atual: false }])[0]).toMatchObject({
            registros: 1,
            aceitos: 1,
            processados: 0,
            diferencas: { "Falha na entrega ou processamento": 1 },
        })
        expect(milestones({ modo: "validacao_externa", situacao: "validado" } as never, []).transmitido).toBe(false)
        for (const situacao of ["aceito", "processado", "expirado", "incerto"])
            expect(retryable({ modo: "transmissao", marketing: {}, situacao, conexaoId: "c" } as never)).toBe(false)
    })
    it("compara só períodos suficientes, mesma configuração e limite inclusivo", () => {
        const rows = Array.from({ length: 60 }, (_, i) => ({ em: +em + (i - 30) * 1000, id: String(i), aceito: i < 45, config: 1 }))
        expect(decline(rows, +em, 30, 50)?.queda).toBe(true)
        expect(decline(rows.slice(1), +em, 30, 15)).toBeNull()
        expect(streak(rows).falhas).toHaveLength(15)
        rows[59].aceito = true
        expect(streak(rows).falhas).toHaveLength(0)
        rows[59].config = 2
        expect(decline(rows, +em, 30, 15)).toBeNull()
    })
})
