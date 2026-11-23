import { z } from "zod"
import { AUDIT_ACTIONS, AUDIT_GLOBAL_COMPANY } from "@/features/audit/constants"
import {
    branchInputSchema,
    branchUpdateSchema,
    companyInputSchema,
    companyUpdateSchema,
    regionInputSchema,
    regionUpdateSchema,
} from "@/features/companies/schemas"
import { userUpdateSchema } from "@/features/users/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Administração global (sem empresa na URL): espelha `/api/companies/**`, `/api/users/**`, `/api/roles/**` e
 * `/api/audit-logs`. Logo, capa, importação de filiais e cadastro em lote ficam fora do MCP.
 */

const companyId = { id: objectIdParam("Id da empresa") }
const branchId = { branchId: objectIdParam("Id da filial") }
const regionId = { regionId: objectIdParam("Id da regional") }
const userId = { id: objectIdParam("Id do usuário") }

export const empresasTools: McpToolDef[] = [
    routeTool({
        name: "empresas_listar",
        title: "Listar empresas",
        description: "Lista todas as empresas cadastradas (administração global).",
        dominio: "empresas",
        risco: "read",
        permissoes: ["companies.view", "users.invite_batch"],
        input: z.object({}),
        method: "GET",
        path: "/companies",
        load: () => import("@/app/api/companies/route"),
    }),
    routeTool({
        name: "empresas_detalhar",
        title: "Detalhar empresa",
        description: "Cadastro de uma empresa (dados e tema).",
        dominio: "empresas",
        risco: "read",
        permissoes: ["companies.view"],
        input: z.object(companyId),
        method: "GET",
        path: "/companies/[id]",
        load: () => import("@/app/api/companies/[id]/route"),
    }),
    routeTool({
        name: "empresas_criar",
        title: "Criar empresa",
        description: "Cria uma empresa (nome, slug único usado na URL, ativa) e, opcionalmente, o tema (cores, descrição, ícone, fundo do menu). Logo e capa não são enviados pelo MCP.",
        dominio: "empresas",
        risco: "write",
        permissoes: ["companies.edit"],
        input: z.object(shapeOf(companyInputSchema)),
        method: "POST",
        path: "/companies",
        load: () => import("@/app/api/companies/route"),
    }),
    routeTool({
        name: "empresas_editar",
        title: "Editar empresa",
        description: "Altera dados ou tema de uma empresa (só os campos informados). Mudar o slug muda a URL da empresa; desativar tira o acesso de todos.",
        dominio: "empresas",
        risco: "write",
        permissoes: ["companies.edit"],
        input: z.object({ ...companyId, ...shapeOf(companyUpdateSchema) }),
        method: "PATCH",
        path: "/companies/[id]",
        load: () => import("@/app/api/companies/[id]/route"),
    }),
    routeTool({
        name: "filiais_listar",
        title: "Listar filiais",
        description: "Filiais de uma empresa.",
        dominio: "empresas",
        risco: "read",
        permissoes: ["companies.view", "users.view"],
        input: z.object(companyId),
        method: "GET",
        path: "/companies/[id]/branches",
        load: () => import("@/app/api/companies/[id]/branches/route"),
    }),
    routeTool({
        name: "filiais_criar",
        title: "Criar filial",
        description: "Cria uma filial na empresa (código, nome, cidade, UF, regional, endereço e coordenadas opcionais — latitude e longitude juntas).",
        dominio: "empresas",
        risco: "write",
        permissoes: ["branches.edit"],
        input: z.object({ ...companyId, ...shapeOf(branchInputSchema) }),
        method: "POST",
        path: "/companies/[id]/branches",
        load: () => import("@/app/api/companies/[id]/branches/route"),
    }),
    routeTool({
        name: "filiais_editar",
        title: "Editar filial",
        description: "Altera uma filial da empresa (só os campos informados).",
        dominio: "empresas",
        risco: "write",
        permissoes: ["branches.edit"],
        input: z.object({ ...companyId, ...branchId, ...shapeOf(branchUpdateSchema) }),
        method: "PATCH",
        path: "/companies/[id]/branches/[branchId]",
        load: () => import("@/app/api/companies/[id]/branches/[branchId]/route"),
    }),
    routeTool({
        name: "regionais_listar",
        title: "Listar regionais",
        description: "Regionais de uma empresa (agrupam filiais).",
        dominio: "empresas",
        risco: "read",
        permissoes: ["companies.view", "users.view"],
        input: z.object(companyId),
        method: "GET",
        path: "/companies/[id]/regions",
        load: () => import("@/app/api/companies/[id]/regions/route"),
    }),
    routeTool({
        name: "regionais_criar",
        title: "Criar regional",
        description: "Cria uma regional na empresa (código, nome e ativa).",
        dominio: "empresas",
        risco: "write",
        permissoes: ["branches.edit"],
        input: z.object({ ...companyId, ...shapeOf(regionInputSchema) }),
        method: "POST",
        path: "/companies/[id]/regions",
        load: () => import("@/app/api/companies/[id]/regions/route"),
    }),
    routeTool({
        name: "regionais_editar",
        title: "Editar regional",
        description: "Altera uma regional da empresa (só os campos informados).",
        dominio: "empresas",
        risco: "write",
        permissoes: ["branches.edit"],
        input: z.object({ ...companyId, ...regionId, ...shapeOf(regionUpdateSchema) }),
        method: "PATCH",
        path: "/companies/[id]/regions/[regionId]",
        load: () => import("@/app/api/companies/[id]/regions/[regionId]/route"),
    }),
]

export const usuariosTools: McpToolDef[] = [
    routeTool({
        name: "usuarios_listar",
        title: "Listar usuários",
        description: "Lista todos os usuários com perfis, vínculos de empresa/filial/regional, último acesso e se a pessoa pode gerenciá-los (hierarquia de perfis).",
        dominio: "usuarios",
        risco: "read",
        permissoes: ["users.view"],
        input: z.object({}),
        method: "GET",
        path: "/users",
        load: () => import("@/app/api/users/route"),
    }),
    routeTool({
        name: "usuarios_perfis_atribuiveis",
        title: "Perfis atribuíveis",
        description: "Perfis ativos, indicando quais a pessoa não pode conceder (acima dela na hierarquia).",
        dominio: "usuarios",
        risco: "read",
        permissoes: ["users.edit", "users.invite_batch"],
        input: z.object({}),
        method: "GET",
        path: "/users/assignable-roles",
        load: () => import("@/app/api/users/assignable-roles/route"),
    }),
    // `usuarios_criar` fica FORA do MCP: definiria e-mail e senha de login de uma conta nova, acesso que
    // sobrevive à revogação do token (ver aicontext/modules/mcp.md). Cadastro de pessoas só pela tela.
    routeTool({
        name: "usuarios_editar",
        title: "Editar usuário",
        description: "Altera nome, celular, ativo, perfis ou vínculos de um usuário (o e-mail não muda). Respeita a hierarquia de perfis.",
        dominio: "usuarios",
        risco: "write",
        permissoes: ["users.edit"],
        input: z.object({ ...userId, ...shapeOf(userUpdateSchema) }),
        method: "PATCH",
        path: "/users/[id]",
        load: () => import("@/app/api/users/[id]/route"),
    }),
    routeTool({
        name: "usuarios_excluir",
        title: "Excluir usuário",
        description: "Exclui definitivamente um usuário (perfil e atribuição) — irreversível. Não exclui a própria conta nem usuário acima na hierarquia.",
        dominio: "usuarios",
        risco: "destructive",
        permissoes: ["users.edit"],
        input: z.object(userId),
        method: "DELETE",
        path: "/users/[id]",
        load: () => import("@/app/api/users/[id]/route"),
    }),
]

export const perfisTools: McpToolDef[] = [
    routeTool({
        name: "perfis_listar",
        title: "Listar perfis",
        description: "Perfis (cargos) na ordem da hierarquia, com busca, filtro de ativos e paginação (sem limit = todos). Quem só vê usuários recebe apenas id, nome, cor e ativo.",
        dominio: "perfis",
        risco: "read",
        permissoes: ["roles.view", "users.view", "users.edit"],
        input: z.object({
            search: z.string().optional().describe("Busca pelo nome"),
            ativo: z.enum(["true", "false"]).optional().describe("Só ativos (true) ou só inativos (false)"),
            page: z.number().int().min(1).optional().describe("Página (a partir de 1)"),
            limit: z.number().int().min(1).optional().describe("Itens por página; omitido = todos"),
        }),
        method: "GET",
        path: "/roles",
        load: () => import("@/app/api/roles/route"),
    }),
    routeTool({
        name: "perfis_detalhar",
        title: "Detalhar perfil",
        description: "Um perfil com permissões, escopos, posição na hierarquia, contagem de membros e autores.",
        dominio: "perfis",
        risco: "read",
        permissoes: ["roles.view"],
        input: z.object({ id: objectIdParam("Id do perfil") }),
        method: "GET",
        path: "/roles/[id]",
        load: () => import("@/app/api/roles/[id]/route"),
    }),
    // Perfis da EMPRESA (ZC-26): só leitura — criar/editar perfil distribui acesso e fica fora do MCP.
    routeTool({
        name: "empresa_perfis_listar",
        title: "Listar perfis da empresa",
        description:
            "Perfis desta empresa na ordem (= hierarquia) dela, com o perfil do dono no topo em leitura, a origem (dono, sincronizado com o global ou da empresa), escopos e quantos usuários da empresa têm cada um.",
        dominio: "perfis",
        risco: "read",
        permissoes: ["company.roles.view"],
        input: z.object({
            search: z.string().optional().describe("Busca pelo nome ou descrição"),
            ativo: z.enum(["true", "false"]).optional().describe("Só ativos (true) ou só inativos (false)"),
        }),
        method: "GET",
        path: "/[slug]/roles",
        load: () => import("@/app/api/[slug]/roles/route"),
    }),
    routeTool({
        name: "empresa_perfis_detalhar",
        title: "Detalhar perfil da empresa",
        description: "Um perfil desta empresa (ou o perfil do dono) com permissões, escopos, origem, se segue o global e autores.",
        dominio: "perfis",
        risco: "read",
        permissoes: ["company.roles.view"],
        input: z.object({ id: objectIdParam("Id do perfil") }),
        method: "GET",
        path: "/[slug]/roles/[id]",
        load: () => import("@/app/api/[slug]/roles/[id]/route"),
    }),
]

const auditInput = z.object({
    page: z.number().int().min(1).optional().describe("Página (a partir de 1)"),
    limit: z.number().int().min(1).max(100).optional().describe("Itens por página (até 100; padrão 10)"),
    de: z.string().optional().describe("Data inicial (AAAA-MM-DD ou ISO)"),
    ate: z.string().optional().describe("Data final (AAAA-MM-DD ou ISO)"),
    usuarios: z.array(z.string().min(1)).optional().describe("Ids dos usuários autores"),
    acao: z.array(z.enum(AUDIT_ACTIONS)).optional().describe("Ações"),
    entidade: z.array(z.string().min(1)).optional().describe("Entidades (ex.: Cliente, Usuario)"),
    empresas: z
        .array(z.union([z.literal(AUDIT_GLOBAL_COMPANY), z.string().regex(/^[a-f0-9]{24}$/i)]))
        .optional()
        .describe(`Ids das empresas e/ou "${AUDIT_GLOBAL_COMPANY}" para eventos globais`),
})

export const auditoriaTools: McpToolDef[] = [
    routeTool({
        name: "auditoria_listar",
        title: "Listar auditoria",
        description: "Trilha de auditoria global (todas as empresas e eventos globais), por período, usuários, ações, entidades e empresas, paginada.",
        dominio: "auditoria",
        risco: "read",
        permissoes: ["audit.view"],
        input: auditInput,
        method: "GET",
        path: "/audit-logs",
        load: () => import("@/app/api/audit-logs/route"),
        // O filtro da rota se chama `empresa`, nome reservado do MCP ao slug: entra como `empresas`.
        request: ({ empresas, ...rest }) => ({ query: { ...rest, empresa: empresas } }),
    }),
]
