/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"

vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileHover", "whileTap", "layout"])
    const motion = new Proxy(
        {},
        {
            get: (_t, tag: string) =>
                function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
                    return React.createElement(tag, Object.fromEntries(Object.entries(props).filter(([k]) => !MOTION_PROPS.has(k))), children)
                },
        },
    )
    return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</> }
})

import AdminUnknownPage from "@/app/(admin)/administracao/[...rest]/page"
import { COMPANY_NAV_ITEMS, ADMIN_NAV_ITEMS } from "@/features/layout/navigation"
import { requiresForPath } from "@/features/layout/utils/route-permissions"

afterEach(cleanup)

describe("rotas previstas mostram 'Em desenvolvimento' (dentro do shell), nunca 404", () => {
    it("endereço desconhecido na administração: aviso dentro do shell com volta ao início", () => {
        render(<AdminUnknownPage />)
        expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeTruthy()
        expect(screen.getByRole("link", { name: "Voltar ao início" }).getAttribute("href")).toBe("/administracao/empresas")
    })

    it("todo item de menu tem página (arquivo existe) e a página exige a mesma permissão do menu", () => {
        // A central de integrações (ZC-71) é uma página só, com caminho opcional (`[[...slug]]`).
        const pageFile = (dir: string) => (dir === "(admin)/administracao/integracoes" ? `src/app/${dir}/[[...slug]]/page.tsx` : `src/app/${dir}/page.tsx`)
        for (const item of COMPANY_NAV_ITEMS) {
            expect(() => readFileSync(pageFile(`[slug]${item.href}`))).not.toThrow()
            expect(requiresForPath(`/acme${item.href}`, "company")).toEqual(item.requires)
        }
        for (const item of ADMIN_NAV_ITEMS) {
            expect(() => readFileSync(pageFile(`(admin)${item.href}`))).not.toThrow()
            expect(requiresForPath(item.href, "admin")).toEqual(item.requires)
        }
    })

    it("administração usa /administracao e o menu chama os perfis de 'Perfis'", () => {
        expect(ADMIN_NAV_ITEMS.every((item) => item.href.startsWith("/administracao/"))).toBe(true)
        expect(ADMIN_NAV_ITEMS.find((item) => item.href === "/administracao/perfis")?.label).toBe("Perfis")
    })
})

describe("layout padrão do Smart Desk", () => {
    it("o espaçamento externo é do shell; páginas não definem contêiner próprio", () => {
        const shell = readFileSync("src/features/layout/components/AppShell.tsx", "utf8")
        // 16, 24 e 32px na lateral: o respiro único das páginas (`PAGE_GUTTER_X`), também usado fora do shell (ZC-9).
        expect(shell).toMatch(/py-6", PAGE_GUTTER_X\)/)
        expect(readFileSync("src/components/crm/page-gutter.ts", "utf8")).toContain('PAGE_GUTTER_X = "px-200 md:px-300 lg:px-400"')
        for (const file of [
            "src/features/companies/components/CompanyDetailPage.tsx",
            "src/features/users/components/UserList.tsx",
            // Páginas públicas dos agentes (ZC-58): casca, página e início sem largura máxima centralizada.
            "src/features/landing/components/LandingShell.tsx",
            "src/features/landing/components/agents/AgentPage.tsx",
            "src/features/landing/components/agents/AgentHero.tsx",
        ]) {
            expect(readFileSync(file, "utf8")).not.toMatch(/mx-auto|max-w-(?:[3-7]xl|screen)/)
        }
    })
})
