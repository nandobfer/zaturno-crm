import { describe, expect, it } from "vitest"
import { DEFAULT_USER_FILTERS, filterUsers, profileOptions, USER_FILTER_SCHEMA } from "@/features/users/utils/user-filters"
import { filterCompanies, DEFAULT_COMPANY_FILTERS, COMPANY_FILTER_SCHEMA } from "@/features/companies/utils/company-filters"
import { parseUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import type { AdminUserDto } from "@/features/users/services/user-admin-service"
import type { CompanyDto } from "@/features/companies/types"

const user = (over: Partial<AdminUserDto>): AdminUserDto => ({
    id: "u",
    nome: "Nome",
    email: "n@x.com",
    ativo: true,
    cargos: [],
    empresas: [],
    ultimoAcesso: null,
    ...over,
})

const users = [
    user({ id: "1", nome: "Ana Souza", email: "ana@x.com", cargos: [{ id: "r-gerente", nome: "Gerente", cor: "azul" }], empresas: [{ companyId: "c1", filiais: [] }] }),
    user({ id: "2", nome: "Bruno Lima", email: "bruno@x.com", ativo: false, cargos: [{ id: "r-vendedor", nome: "Vendedor", cor: "verde" }] }),
    user({ id: "3", nome: "Carla", email: "carla@x.com", empresas: [{ companyId: "c2", filiais: [] }] }),
]

describe("filtros de usuários", () => {
    it("combina perfis, empresas e status (AND entre filtros)", () => {
        expect(filterUsers(users, { ...DEFAULT_USER_FILTERS, perfis: ["r-gerente"] }).map((u) => u.id)).toEqual(["1"])
        expect(filterUsers(users, { ...DEFAULT_USER_FILTERS, empresas: ["c1", "c2"] }).map((u) => u.id)).toEqual(["1", "3"])
        expect(filterUsers(users, { ...DEFAULT_USER_FILTERS, status: ["inativo"] }).map((u) => u.id)).toEqual(["2"])
        expect(filterUsers(users, { ...DEFAULT_USER_FILTERS, status: ["inativo"], perfis: ["r-gerente"] })).toEqual([])
    })

    it("busca tolera erro de digitação", () => {
        expect(filterUsers(users, { ...DEFAULT_USER_FILTERS, search: "brunno" }).map((u) => u.id)).toEqual(["2"])
    })

    it("busca sem acento encontra o nome com acento (#74)", () => {
        const withAccent = [...users, user({ id: "4", nome: "João Araújo", email: "joao@x.com" })]
        expect(filterUsers(withAccent, { ...DEFAULT_USER_FILTERS, search: "joao araujo" }).map((u) => u.id)).toEqual(["4"])
    })

    it("opções de perfil vêm da própria lista, ordenadas", () => {
        expect(profileOptions(users)).toEqual([
            { value: "r-gerente", label: "Gerente" },
            { value: "r-vendedor", label: "Vendedor" },
        ])
    })

    it("lê da URL e descarta status desconhecido, inclusive o antigo \"pendente\" (#301)", () => {
        expect(parseUrlFilters("?status=ativo,pendente,xpto&perfis=r1", DEFAULT_USER_FILTERS, USER_FILTER_SCHEMA)).toEqual({
            ...DEFAULT_USER_FILTERS,
            status: ["ativo"],
            perfis: ["r1"],
        })
    })
})

describe("filtros de empresas", () => {
    const companies = [{ id: "c1", nome: "Acme", slug: "acme", ativa: true }, { id: "c2", nome: "Beta", slug: "beta", ativa: false }] as CompanyDto[]

    it("filtra por status e busca por nome/identificador", () => {
        expect(filterCompanies(companies, { ...DEFAULT_COMPANY_FILTERS, status: ["inativa"] }).map((c) => c.id)).toEqual(["c2"])
        expect(filterCompanies(companies, { ...DEFAULT_COMPANY_FILTERS, search: "acme" }).map((c) => c.id)).toEqual(["c1"])
        expect(parseUrlFilters("?status=ativa", DEFAULT_COMPANY_FILTERS, COMPANY_FILTER_SCHEMA).status).toEqual(["ativa"])
        expect(parseUrlFilters("?plano=lua,sol", DEFAULT_COMPANY_FILTERS, COMPANY_FILTER_SCHEMA).plano).toEqual(["lua", "sol"])
    })

    it("busca sem acento encontra a empresa com acento (#74)", () => {
        const list = [...companies, { id: "c3", nome: "Órbita Pneus", slug: "orbita-pneus", ativa: true }] as CompanyDto[]
        expect(filterCompanies(list, { ...DEFAULT_COMPANY_FILTERS, search: "orbita pneus" }).map((c) => c.id)).toEqual(["c3"])
    })
})
