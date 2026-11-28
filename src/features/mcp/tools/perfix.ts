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
            await import("@/lib/integrations/runtime")
            // Catálogo sem os grupos: o turno do assistente roda fora de requisição e os grupos leem a sessão.
            const { getPerfixCatalog, getPerfixVersion } = await import("@nandobfer/integracoes/perfix/server")
            const [catalogo, versao] = await Promise.all([getPerfixCatalog(), getPerfixVersion()])
            return { versao, permissoes: catalogo.permissoes, escopos: catalogo.escopos, perfisGlobais: catalogo.perfisGlobais }
        },
    }),
]
