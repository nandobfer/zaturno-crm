import { z } from "zod"
import { listTokenCompanies } from "../server/company-resolver"
import { customTool, routeTool, type McpToolDef } from "./define"

/** Contexto da conta (domínio `geral`, sempre liberado, sem dado de negócio) e membros/filiais da empresa (domínio `equipe`). */
export const geralTools: McpToolDef[] = [
    customTool({
        name: "conta_resumo",
        title: "Resumo da conta",
        description: "Quem é o dono do token: nome, e-mail, perfis ativos, permissões efetivas e a última empresa acessada. Use para saber o que você pode fazer antes de chamar as ferramentas.",
        dominio: "geral",
        risco: "read",
        permissoes: [],
        input: z.object({}),
        execute: async (_input, { auth }) => ({
            id: auth.userId,
            nome: auth.user?.nome ?? "",
            email: auth.user?.email ?? "",
            perfis: auth.roles.map((role) => ({ id: role.id, nome: role.nome })),
            administrador: auth.isAdministrator,
            permissoes: [...auth.effective],
            ultimaEmpresaId: auth.user?.ultimaEmpresaId ?? null,
        }),
    }),
    customTool({
        name: "empresas_listar_minhas",
        title: "Minhas empresas",
        description: "Empresas ativas que você acessa, com o slug a informar no parâmetro \"empresa\" das demais ferramentas.",
        dominio: "geral",
        risco: "read",
        permissoes: [],
        input: z.object({}),
        execute: async (_input, { auth }) => {
            const empresas = await listTokenCompanies(auth)
            return { total: empresas.length, ultimaEmpresaId: auth.user?.ultimaEmpresaId ?? null, empresas }
        },
    }),
    routeTool({
        name: "empresa_membros_listar",
        title: "Membros da empresa",
        description: "Pessoas da empresa (para escolher responsável, vendedor ou destino de repasse).",
        dominio: "equipe",
        risco: "read",
        permissoes: ["clients.view", "funnel.view", "conversations.view", "campaigns.view", "dashboard.team"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/members",
        load: () => import("@/app/api/[slug]/members/route"),
    }),
    routeTool({
        name: "empresa_filiais_listar",
        title: "Filiais da empresa",
        description: "Filiais ativas da empresa no escopo do módulo indicado em \"para\" (padrão clientes); para=transfer lista todas para quem pode trocar a filial do cliente.",
        dominio: "equipe",
        risco: "read",
        permissoes: ["clients.view", "funnel.view", "conversations.view", "campaigns.view", "offers.view", "dashboard.view", "quotes.view", "portfolios.view"],
        input: z.object({ para: z.enum(["clients", "funnel", "conversations", "campaigns", "offers", "dashboard", "quotes", "portfolios", "transfer"]).optional().describe("Módulo cujo escopo de filial vale") }),
        method: "GET",
        path: "/[slug]/branches",
        load: () => import("@/app/api/[slug]/branches/route"),
    }),
]
