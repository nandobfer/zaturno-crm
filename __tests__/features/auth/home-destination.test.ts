import { describe, expect, it } from "vitest"
import { destinationHref, resolveHomeDestination } from "@/features/auth/utils/home-destination"

const companies = (...slugs: string[]) => slugs.map((slug) => ({ slug }))
const allows = (...granted: string[]) => (keys: readonly string[]) => keys.some((key) => granted.includes(key))
/** Administrador: acessa alguma tela da administração (aqui, o cadastro de empresas). */
const admin = allows("companies.view", "dashboard.view")

describe("resolveHomeDestination", () => {
    it("sem sessão, vai ao login", () => {
        expect(resolveHomeDestination("signed-out", [], admin)).toEqual({ kind: "login" })
    })

    it("sessão sem perfil ativo fica bloqueada, mesmo para o administrador", () => {
        expect(resolveHomeDestination("no-profile", companies("acme"), admin)).toEqual({ kind: "blocked" })
    })

    it("não-administrador sem empresas fica bloqueado (destino nulo)", () => {
        const destination = resolveHomeDestination("ok", [], allows("dashboard.view"))
        expect(destination).toEqual({ kind: "blocked" })
        expect(destinationHref(destination)).toBeNull()
    })

    it("não-administrador com uma empresa vai direto ao dashboard dela", () => {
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

    it("não-administrador com duas ou mais vai à escolha de empresa", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme", "beta"), allows()))).toBe("/inicio")
    })

    it("#12: administrador com uma empresa só fica no hub, não entra direto no CRM", () => {
        expect(resolveHomeDestination("ok", companies("acme"), admin)).toEqual({ kind: "hub", href: "/inicio" })
    })

    it("#12: administrador sem empresas fica no hub (vazio com \"Criar a primeira empresa\"), não no bloqueio", () => {
        expect(resolveHomeDestination("ok", [], allows("users.view"))).toEqual({ kind: "hub", href: "/inicio" })
    })

    it("#12: administrador com várias empresas fica no hub", () => {
        expect(destinationHref(resolveHomeDestination("ok", companies("acme", "beta"), admin))).toBe("/inicio")
    })

    it("#12: o critério de administrador é qualquer tela da administração (ex.: só auditoria)", () => {
        expect(resolveHomeDestination("ok", companies("acme"), allows("audit.view", "dashboard.view"))).toEqual({ kind: "hub", href: "/inicio" })
    })
})
