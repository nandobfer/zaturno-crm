import { z } from "zod"
import { customTool, McpToolError, type McpToolDef } from "./define"

/**
 * Integração Perfix (ZC-71): leitura da biblioteca de permissões — versão em uso (e se há versão nova), catálogo,
 * escopos e os perfis globais na ordem da hierarquia. Só leitura: trocar o perfil padrão dos novos usuários concede
 * acesso a toda conta nova e por isso NÃO entra no catálogo (como criar perfil, convite ou permissão).
 */
export const perfixTools: McpToolDef[] = [
    customTool({
        name: "perfix_status",
        title: "Ver a biblioteca de permissões (Perfix)",
        description:
            "Versão do Perfix em uso (commit fixado e versão do pacote) e se há versão nova, quantas permissões o catálogo tem, os escopos (com a dependência entre eles) e os perfis globais na ordem da hierarquia (posição, acesso total, número de permissões e escopos restringidos).",
        dominio: "perfis",
        risco: "read",
        permissoes: ["integrations.perfix.view"],
        input: z.object({}),
        execute: async (_input, { auth }) => {
            if (!auth.can("integrations.perfix.view")) throw new McpToolError("Acesso restrito: permissão insuficiente", "FORBIDDEN", 403)
            const [{ getPerfixOverview }, { getPerfixVersion }] = await Promise.all([import("@/features/perfix/server/status"), import("@/features/perfix/server/version-check")])
            const [overview, versao] = await Promise.all([getPerfixOverview(), getPerfixVersion()])
            return { versao, permissoes: overview.permissoes, escopos: overview.escopos, perfisGlobais: overview.perfisGlobais }
        },
    }),
]
