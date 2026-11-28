import { z } from "zod"
import { guideContentSchema, guideCreateSchema, guidePublishSchema, guideRouteField } from "@/features/guides/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Integração "Guias" (ZC-24): o ciclo inteiro dos guias de primeiros passos, espelhando as rotas
 * `/api/integrations/guides/*` (mesmas permissões e auditoria com a origem). O realce na tela é só do agente
 * assistente (ferramenta própria `tela_destacar`), não do MCP.
 *
 * Regra das escritas: publique versão nova só quando o guia ficou errado (texto, elemento que saiu da tela) ou há
 * informação nova relevante — nunca por refactor, layout ou texto que o guia não menciona. Use apenas os elementos
 * de `guias_elementos_listar`; nunca invente um.
 */

const WRITE_RULE = "Só publique quando o guia ficou errado ou há informação nova relevante para a pessoa; nada por refactor ou layout."
const guideId = objectIdParam("Id do guia")
const rev = z.number().int().min(0).describe("Revisão lida do guia (`rev` de guias_detalhar); a corrida recebe 409")
const versao = z.number().int().min(1).describe("Número da versão")
const load = {
    list: () => import("@/features/integrations/routes/guides/guias/route"),
    detail: () => import("@/features/integrations/routes/guides/guias/[id]/route"),
    draft: () => import("@/features/integrations/routes/guides/guias/[id]/rascunho/route"),
    versions: () => import("@/features/integrations/routes/guides/guias/[id]/versoes/route"),
    version: () => import("@/features/integrations/routes/guides/guias/[id]/versoes/[versao]/route"),
    activate: () => import("@/features/integrations/routes/guides/guias/[id]/versoes/[versao]/ativar/route"),
}

export const guiasTools: McpToolDef[] = [
    routeTool({
        name: "guias_listar",
        title: "Listar guias",
        description: "Lista os guias de primeiros passos por tela: rota, título, ativo, versão vigente, publicação e elementos não encontrados.",
        dominio: "guias",
        risco: "read",
        permissoes: ["integrations.guides.view"],
        input: z.object({ situacao: z.enum(["ativos", "inativos", "arquivados", "todos"]).optional().describe("Filtro (padrão: todos)") }),
        method: "GET",
        path: "/integrations/guides/guias",
        load: load.list,
    }),
    routeTool({
        name: "guias_detalhar",
        title: "Ver guia",
        description: "Um guia: rascunho, versão vigente com os passos e destaques, histórico de versões, elementos não encontrados e `rev`.",
        dominio: "guias",
        risco: "read",
        permissoes: ["integrations.guides.view"],
        input: z.object({ id: guideId }),
        method: "GET",
        path: "/integrations/guides/guias/[id]",
        load: load.detail,
    }),
    routeTool({
        name: "guias_versao_detalhar",
        title: "Ver versão do guia",
        description: "Conteúdo de uma versão publicada do guia (somente leitura).",
        dominio: "guias",
        risco: "read",
        permissoes: ["integrations.guides.view"],
        input: z.object({ id: guideId, versao: versao }),
        method: "GET",
        path: "/integrations/guides/guias/[id]/versoes/[versao]",
        load: load.version,
    }),
    routeTool({
        name: "guias_rotas_listar",
        title: "Listar telas para guia",
        description: "Telas que aceitam guia (padrão da rota, com {empresa} no lugar da empresa) e o guia existente de cada uma.",
        dominio: "guias",
        risco: "read",
        permissoes: ["integrations.guides.view"],
        input: z.object({}),
        method: "GET",
        path: "/integrations/guides/rotas",
        load: () => import("@/features/integrations/routes/guides/rotas/route"),
    }),
    routeTool({
        name: "guias_elementos_listar",
        title: "Listar elementos destacáveis",
        description: "Elementos identificados que um passo da tela pode destacar (inclui o menu). Use só estes ids nos passos.",
        dominio: "guias",
        risco: "read",
        permissoes: ["integrations.guides.view"],
        input: z.object({ rota: guideRouteField }),
        method: "GET",
        path: "/integrations/guides/elementos",
        load: () => import("@/features/integrations/routes/guides/elementos/route"),
    }),
    routeTool({
        name: "guias_criar",
        title: "Criar guia",
        description: "Cria o guia de uma tela (inativo, com rascunho de um passo). Uma tela só tem um guia.",
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object(shapeOf(guideCreateSchema)),
        method: "POST",
        path: "/integrations/guides/guias",
        load: load.list,
    }),
    routeTool({
        name: "guias_editar_rascunho",
        title: "Editar rascunho do guia",
        description: `Grava o rascunho inteiro do guia (título e passos com texto, destaques e botões). Não altera a vigente. ${WRITE_RULE}`,
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, rev, conteudo: guideContentSchema }),
        method: "PUT",
        path: "/integrations/guides/guias/[id]/rascunho",
        load: load.draft,
    }),
    routeTool({
        name: "guias_descartar_rascunho",
        title: "Desfazer rascunho do guia",
        description: "Volta o rascunho para a versão vigente (o histórico não muda).",
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, rev }),
        method: "DELETE",
        path: "/integrations/guides/guias/[id]/rascunho",
        load: load.draft,
    }),
    routeTool({
        name: "guias_publicar",
        title: "Publicar versão do guia",
        description: `Publica o rascunho (ou o conteúdo enviado) como versão nova e ativa; nunca edita uma versão publicada. ${WRITE_RULE}`,
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, ...shapeOf(guidePublishSchema) }),
        method: "POST",
        path: "/integrations/guides/guias/[id]/versoes",
        load: load.versions,
    }),
    routeTool({
        name: "guias_ativar_versao",
        title: "Tornar versão ativa",
        description: "Reativa uma versão do histórico como a vigente (sem criar versão nova; não reexibe para quem já viu).",
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, versao, rev }),
        method: "POST",
        path: "/integrations/guides/guias/[id]/versoes/[versao]/ativar",
        load: load.activate,
    }),
    routeTool({
        name: "guias_alterar_status",
        title: "Ativar ou desativar guia",
        description: "Liga ou desliga o guia da tela (ativar exige versão publicada).",
        dominio: "guias",
        risco: "write",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, rev, ativo: z.boolean().describe("true ativa; false desativa") }),
        method: "PATCH",
        path: "/integrations/guides/guias/[id]",
        load: load.detail,
    }),
    routeTool({
        name: "guias_arquivar",
        title: "Arquivar guia",
        description: "Arquiva o guia: some para todos e da lista de sessões, e a tela fica livre para outro guia.",
        dominio: "guias",
        risco: "destructive",
        permissoes: ["integrations.guides.edit"],
        input: z.object({ id: guideId, rev }),
        method: "PATCH",
        path: "/integrations/guides/guias/[id]",
        load: load.detail,
        request: (input) => ({ params: { id: String(input.id) }, body: { rev: input.rev, arquivado: true } }),
    }),
]
