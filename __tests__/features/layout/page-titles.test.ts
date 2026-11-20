import { describe, expect, it, vi } from "vitest"

// Telas da administração: aqui só importa o `metadata` da rota, não o conteúdo.
vi.mock("@/features/companies/components/CompanyList", () => ({ CompanyList: () => null }))
vi.mock("@/features/users/components/UserList", () => ({ UserList: () => null }))
vi.mock("@/features/roles/components/RoleList", () => ({ RoleList: () => null }))
vi.mock("@/features/integrations/components/IntegrationList", () => ({ IntegrationList: () => null }))
vi.mock("@/features/audit/components/AuditLogList", () => ({ AuditLogList: () => null }))
vi.mock("@/features/integrations/components/IntegrationDetailPage", () => ({ IntegrationDetailPage: () => null }))

import { ADMIN_NAV_ITEMS, COMPANY_NAV_ITEMS } from "@/features/layout/navigation"
import { formatPageTitle, PAGE_TITLES, TITLE_TEMPLATE } from "@/features/layout/page-titles"
import { getIntegrationDef } from "@/lib/integrations/catalog"
import * as empresasPage from "@/app/(admin)/administracao/empresas/page"
import * as usuariosPage from "@/app/(admin)/administracao/usuarios/page"
import * as perfisPage from "@/app/(admin)/administracao/perfis/page"
import * as integracoesPage from "@/app/(admin)/administracao/integracoes/page"
import * as auditoriaPage from "@/app/(admin)/administracao/auditoria/page"
import * as integracaoPage from "@/app/(admin)/administracao/integracoes/[id]/page"

/** Palavras que podem ter maiúscula fora do início (nomes próprios e siglas). */
const PROPER_NOUNS = new Set<string>(["CRM", "WhatsApp"])

const navTitle = (href: string) => [...COMPANY_NAV_ITEMS, ...ADMIN_NAV_ITEMS].find((item) => item.href === href)

/** Simula o template do layout raiz: "%s · Zaturno". */
const tab = (title: unknown) => TITLE_TEMPLATE.replace("%s", String(title))

describe("títulos de página — um nome só por tela (GO-DEV-804)", () => {
    it("aba do navegador no padrão \"{Título} · Zaturno\"", () => {
        expect(formatPageTitle("Empresas")).toBe("Empresas · Zaturno")
        expect(tab(PAGE_TITLES.users)).toBe(formatPageTitle("Usuários"))
    })

    it("o caminho do topo (title do menu) usa sempre um título de página", () => {
        const titles = new Set<string>(Object.values(PAGE_TITLES))
        for (const item of [...COMPANY_NAV_ITEMS, ...ADMIN_NAV_ITEMS]) expect(titles.has(item.title)).toBe(true)
    })

    it("BUG-22: menu curto e caminho igual ao título nas telas citadas", () => {
        expect(navTitle("/funil")).toMatchObject({ label: "Funil", title: "Funil de cotações" })
        expect(navTitle("/clientes")).toMatchObject({ label: "Clientes", title: "Clientes" })
        expect(navTitle("/administracao/perfis")).toMatchObject({ label: "Perfis", title: "Cadastro de perfis" })
    })

    it("maiúscula só na primeira palavra e nos nomes próprios", () => {
        for (const title of Object.values(PAGE_TITLES)) {
            const [, ...rest] = title.split(" ")
            for (const word of rest) {
                if (PROPER_NOUNS.has(word)) continue
                expect(word, `"${title}"`).toBe(word.toLowerCase())
            }
        }
    })

    it("BUG-28: telas da administração declaram o título e a aba deixa de ser \"CRM Marketing Campanhas\"", () => {
        expect(tab(empresasPage.metadata.title)).toBe("Empresas · Zaturno")
        expect(tab(usuariosPage.metadata.title)).toBe("Usuários · Zaturno")
        expect(tab(perfisPage.metadata.title)).toBe("Cadastro de perfis · Zaturno")
        expect(tab(integracoesPage.metadata.title)).toBe("Integrações · Zaturno")
        expect(tab(auditoriaPage.metadata.title)).toBe("Trilha de auditoria · Zaturno")
    })

    it("detalhe da integração: aba com o nome do catálogo; id desconhecido cai no genérico", async () => {
        const known = await integracaoPage.generateMetadata({ params: Promise.resolve({ id: "ai" }) })
        expect(known.title).toBe(getIntegrationDef("ai")?.name)
        const unknown = await integracaoPage.generateMetadata({ params: Promise.resolve({ id: "nao-existe" }) })
        expect(unknown.title).toBe("Integração")
    })
})
