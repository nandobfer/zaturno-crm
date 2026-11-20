import { describe, expect, it } from "vitest"
import { destinationHref, resolveHomeDestination } from "@/features/auth/utils/home-destination"

const companies = (...slugs: string[]) => slugs.map((slug) => ({ slug }))
const allows = (...granted: string[]) => (keys: readonly string[]) => keys.some((key) => granted.includes(key))
const all = () => true

describe("resolveHomeDestination", () => {
    it("sem sessão, vai ao login", () => {
        expect(resolveHomeDestination("signed-out", [], all)).toEqual({ kind: "login" })
    })

    it("sessão sem perfil ativo fica bloqueada", () => {
        expect(resolveHomeDestination("no-profile", companies("acme"), all)).toEqual({ kind: "blocked" })
    })

    it("sem empresas fica bloqueada (destino nulo)", () => {
        const destination = resolveHomeDestination("ok", [], all)
        expect(destination).toEqual({ kind: "blocked" })
        expect(destinationHref(destination)).toBeNull()
    })

    it("com uma empresa, vai direto ao dashboard dela", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme"), allows("dashboard.view")))).toBe("/acme/dashboard")
    })

    it("regressão #225: com uma empresa e sem dashboard.view, vai à primeira tela permitida", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme"), allows("clients.view")))).toBe("/acme/clientes")
    })

    it("com uma empresa e só stock.view, entra no CRM em vez de ficar bloqueada", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme"), allows("stock.view")))).toBe("/acme/estoque")
    })

    it("regressão #225: com uma empresa e nenhuma tela liberada, fica bloqueada em vez de ir e voltar", () => {
        expect(resolveHomeDestination("ok", companies("acme"), allows())).toEqual({ kind: "blocked" })
    })

    it("com duas ou mais, vai à escolha de empresa", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme", "beta"), allows()))).toBe("/")
    })
})
