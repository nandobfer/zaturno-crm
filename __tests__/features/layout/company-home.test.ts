import { describe, expect, it } from "vitest"
import { companyHomeHref, companyHomePath, safeHomeHref } from "@/features/layout/utils/company-home"

const allows = (...granted: string[]) => (keys: readonly string[]) => keys.some((key) => granted.includes(key))

describe("tela inicial da empresa (#225)", () => {
    it("o Dashboard vem primeiro quando o perfil o acessa", () => {
        expect(companyHomePath(allows("my_day.view", "dashboard.view"))).toBe("/dashboard")
        expect(companyHomeHref("acme", allows("dashboard.view"))).toBe("/acme/dashboard")
    })

    it("sem Dashboard, a primeira tela permitida na ordem do menu", () => {
        expect(companyHomePath(allows("my_day.view", "funnel.view"))).toBe("/meu-dia")
        expect(companyHomePath(allows("products.view"))).toBe("/produtos")
    })

    it("telas que dependem de recurso ligado ficam por último", () => {
        expect(companyHomePath(allows("stock.view", "clients.view"))).toBe("/clientes")
        expect(companyHomePath(allows("classificador.opportunities", "offers.view"))).toBe("/ofertas")
    })

    it("perfil que só acessa telas dependentes de recurso ainda tem tela inicial", () => {
        expect(companyHomeHref("acme", allows("stock.view"))).toBe("/acme/estoque")
        expect(companyHomePath(allows("visits.view"))).toBe("/visitas")
        expect(companyHomePath(allows("classificador.results"))).toBe("/classificador/resultado")
    })

    it("sem nenhuma tela permitida devolve null", () => {
        expect(companyHomeHref("acme", allows())).toBeNull()
    })

    it("o destino de 'Retornar' nunca é a tela atual", () => {
        expect(safeHomeHref("/acme/dashboard", "/acme/dashboard")).toBe("/inicio")
        expect(safeHomeHref(null, "/acme/funil")).toBe("/inicio")
        expect(safeHomeHref("/acme/funil", "/acme/dashboard")).toBe("/acme/funil")
    })
})
