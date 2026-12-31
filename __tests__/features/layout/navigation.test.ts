import { describe, expect, it } from "vitest"
import { ADMIN_NAV, COMPANY_AREAS, COMPANY_NAV, COMPANY_NAV_ITEMS, activeItem, adminHomeHref, badgeLabel, formatBadge, visibleAreas, visibleSections, withFeatures } from "@/features/layout/navigation"
import type { PermissionKey } from "@/lib/permissions/catalog"

const allow = (keys: string[]) => (required: readonly PermissionKey[]) => required.some((key) => keys.includes(key))

describe("navegação em seções (padrão SideNavigation do DS Zaturno)", () => {
    it("toda seção tem id único e no máximo 7 itens", () => {
        for (const sections of [COMPANY_NAV, ADMIN_NAV]) {
            const ids = sections.map((section) => section.id)
            expect(new Set(ids).size).toBe(ids.length)
            for (const section of sections) expect(section.items.length).toBeLessThanOrEqual(7)
        }
    })

    it("itens agrupados nas áreas da issue #188 (Meu dia no topo de Vendas; Visitas da issue #51)", () => {
        const byArea = Object.fromEntries(COMPANY_AREAS.map((area) => [area.label, COMPANY_NAV.filter((section) => section.area === area.id).flatMap((section) => section.items.map((item) => item.label))]))
        expect(byArea).toEqual({
            Vendas: ["Meu dia", "Dashboard", "Alertas", "Minha carteira", "Tarefas", "Agenda", "Funil", "Visitas", "Atendimento"],
            Marketing: ["Marketing", "Campanhas", "Ofertas", "Oportunidades", "Resultado"],
            Gestão: ["Carteiras"],
            Cadastros: ["Produtos", "Estoque", "Clientes", "Empresa", "Usuários", "Perfis"],
            Empresa: ["Configurações", "Meu plano"],
        })
        expect(COMPANY_NAV_ITEMS).toHaveLength(23)
    })

    it("ZC-17: Cadastros › Empresa e Usuários só com as chaves da empresa", () => {
        const items = (keys: string[]) => visibleSections(COMPANY_NAV, allow(keys)).flatMap((section) => section.items.map((item) => item.href))
        expect(items(["company.data.view"])).toEqual(["/empresa"])
        expect(items(["company.users.view"])).toEqual(["/usuarios"])
        // ZC-26: Perfis da empresa vem logo depois de Usuários.
        expect(items(["company.roles.view"])).toEqual(["/perfis"])
        expect(activeItem(COMPANY_NAV, "/acme", "/acme/perfis/novo")?.label).toBe("Perfis")
        // Quem só edita ou importa filiais também chega a Cadastros › Empresa (abas Regionais e Filiais).
        expect(items(["company.branches.edit"])).toEqual(["/empresa"])
        expect(items(["company.branches.import"])).toEqual(["/empresa"])
        // As chaves globais da Administração não abrem os menus da empresa.
        expect(items(["companies.edit", "users.edit"])).toEqual([])
        expect(activeItem(COMPANY_NAV, "/acme", "/acme/usuarios")?.label).toBe("Usuários")
    })

    it("área sem item visível some", () => {
        const sections = visibleSections(COMPANY_NAV, allow(["dashboard.view", "clients.view"]))
        expect(visibleAreas(COMPANY_AREAS, sections).map((area) => area.id)).toEqual(["vendas", "cadastros"])
    })

    it("só um item ativo: o de caminho mais próximo da página aberta", () => {
        expect(activeItem(COMPANY_NAV, "/acme", "/acme/classificador/resultado/x")?.label).toBe("Resultado")
        expect(activeItem(COMPANY_NAV, "/acme", "/acme/carteiras")?.label).toBe("Carteiras")
        expect(activeItem(COMPANY_NAV, "/acme", "/acme/inexistente")).toBeUndefined()
    })

    it("atalho da Administração: a primeira tela dela que a pessoa acessa", () => {
        expect(adminHomeHref(allow(["roles.view"]))).toBe("/administracao/perfis")
        expect(adminHomeHref(() => false)).toBeNull()
    })

    it("filtra itens pela permissão e esconde a seção que ficou vazia", () => {
        const sections = visibleSections(COMPANY_NAV, allow(["dashboard.view", "clients.view"]))
        expect(sections.map((section) => section.id)).toEqual(["inicio", "cadastros"])
        expect(sections[1]!.items.map((item) => item.label)).toEqual(["Clientes"])
    })

    it("sem nenhuma permissão, nenhuma seção aparece", () => {
        expect(visibleSections(COMPANY_NAV, () => false)).toEqual([])
    })
})

describe("contadores do menu", () => {
    it("formata em pt-BR com limite 99+", () => {
        expect(formatBadge(7)).toBe("7")
        expect(formatBadge(99)).toBe("99")
        expect(formatBadge(100)).toBe("99+")
    })

    it("texto para leitor de tela inclui a quantidade e concorda no singular/plural", () => {
        expect(badgeLabel("unread", 1)).toBe("1 conversa não lida")
        expect(badgeLabel("unread", 3)).toBe("3 conversas não lidas")
        expect(badgeLabel("leads", 1)).toBe("1 lead novo")
        expect(badgeLabel("leads", 1200)).toBe("1.200 leads novos")
    })

    it("Estoque só aparece com \"Ver estoque\" e a empresa com fonte de estoque (issue #116, critério 8)", () => {
        const labels = (sections: ReturnType<typeof visibleSections>) => sections.flatMap((section) => section.items.map((item) => item.label))
        const seller = allow(["products.view", "stock.view"])
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { stock: true }), seller))).toContain("Estoque")
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { stock: false }), seller))).not.toContain("Estoque")
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { stock: true }), allow(["products.view"])))).not.toContain("Estoque")
    })

    it("Visitas só aparece com \"Ver as próprias visitas\" e Visitas ligado na empresa (issue #51)", () => {
        const labels = (sections: ReturnType<typeof visibleSections>) => sections.flatMap((section) => section.items.map((item) => item.label))
        const seller = allow(["visits.view"])
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { visits: true }), seller))).toContain("Visitas")
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { visits: false }), seller))).not.toContain("Visitas")
        expect(labels(visibleSections(withFeatures(COMPANY_NAV, { visits: true }), allow(["agenda.own"])))).not.toContain("Visitas")
    })
})
