import { z } from "zod"
import {
    assignLeadSchema,
    clientLeadSchema,
    interestSchema,
    leadListQuerySchema,
    leadTableQuerySchema,
    moveLeadSchema,
    temporaryLeadSchema,
} from "@/features/funnel/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/** Funil de vendas (`funnel.*`): espelha `/api/{slug}/leads/**`. */

const leadId = { id: objectIdParam("Id do lead") }

/** Corpo do POST: união discriminada por `tipo` achatada num objeto; a rota valida a variante escolhida. */
const createLeadInput = z.object({
    tipo: z.enum(["cliente", "temporario"]).describe("cliente = lead de um cliente da base (exige clientId); temporario = lead sem cliente (exige nome e celular)"),
    etapa: clientLeadSchema.shape.etapa,
    clientId: clientLeadSchema.shape.clientId.optional().describe("Id do cliente (tipo=cliente)"),
    nome: temporaryLeadSchema.shape.nome.optional().describe("Nome do contato (tipo=temporario)"),
    celular: temporaryLeadSchema.shape.celular.optional().describe("WhatsApp do contato (tipo=temporario)"),
    filialId: temporaryLeadSchema.shape.filialId.describe("Filial (tipo=temporario; obrigatória quando a empresa tem filiais)"),
    responsavelId: clientLeadSchema.shape.responsavelId.describe("Responsável; vazio = quem cria. Outro usuário exige funnel.assign"),
})

export const funilTools: McpToolDef[] = [
    routeTool({
        name: "funil_listar_leads",
        title: "Listar leads do funil",
        description:
            "Cards do funil por coluna (etapa) no escopo, com contagens, 'Em cotação' e desfechos. Filtros: busca, filial, campanha, responsável ('sem' = sem responsável), período de/ate, interesse mínimo e campanha encerrada; ordenar por ordem do funil ou interesse.",
        dominio: "funil",
        risco: "read",
        permissoes: ["funnel.view"],
        input: z.object(shapeOf(leadListQuerySchema)),
        method: "GET",
        path: "/[slug]/leads",
        load: () => import("@/app/api/[slug]/leads/route"),
    }),
    routeTool({
        name: "funil_tabela_leads",
        title: "Tabela de leads",
        description:
            "Visão Lista do funil, paginada (pagina/porPagina): filtros do kanban mais etapa, tempo parado, cotação (com recortes nc* para 'não fechada'), janela, ordenação por coluna (ordem=coluna:asc|desc) e campos personalizados pedidos.",
        dominio: "funil",
        risco: "read",
        permissoes: ["funnel.view"],
        input: z.object(shapeOf(leadTableQuerySchema)),
        method: "GET",
        path: "/[slug]/leads/table",
        load: () => import("@/app/api/[slug]/leads/table/route"),
    }),
    routeTool({
        name: "funil_eventos_lead",
        title: "Histórico do lead",
        description: "Eventos do histórico de um lead (movimentos, atribuições, cotações etc.).",
        dominio: "funil",
        risco: "read",
        permissoes: ["funnel.view"],
        input: z.object(leadId),
        method: "GET",
        path: "/[slug]/leads/[id]/events",
        load: () => import("@/app/api/[slug]/leads/[id]/events/route"),
    }),
    routeTool({
        name: "funil_criar_lead",
        title: "Criar lead",
        description:
            "Cria um lead manualmente em Prospecção, Lead ou Venda quente: de um cliente da base (tipo=cliente) ou temporário com nome e WhatsApp (tipo=temporario). Falha (409) se o cliente/contato já está no funil.",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.create"],
        input: createLeadInput,
        method: "POST",
        path: "/[slug]/leads",
        load: () => import("@/app/api/[slug]/leads/route"),
    }),
    routeTool({
        name: "funil_mover_lead",
        title: "Mover lead",
        description:
            "Move o lead de etapa, marca como perdido (etapa=perdido com motivoPerda) ou reabre um lead perdido (move para uma etapa ativa). Exige justificativa quando o movimento foge da categorização automática; na conversão pode exigir a cotação aceita e os itens aceitos; voltar para Prospecção/Lead exige confirmar o cancelamento das cotações abertas. Cada ação depende da permissão correspondente (mover, marcar perdido, reabrir).",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.move", "funnel.mark_lost", "funnel.reopen"],
        input: z.object({ ...leadId, ...shapeOf(moveLeadSchema) }),
        method: "PATCH",
        path: "/[slug]/leads/[id]/move",
        load: () => import("@/app/api/[slug]/leads/[id]/move/route"),
    }),
    routeTool({
        name: "funil_atribuir_lead",
        title: "Atribuir lead",
        description: "Define o responsável do lead (null remove o responsável).",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.assign"],
        input: z.object({ ...leadId, ...shapeOf(assignLeadSchema) }),
        method: "PATCH",
        path: "/[slug]/leads/[id]/assign",
        load: () => import("@/app/api/[slug]/leads/[id]/assign/route"),
    }),
    routeTool({
        name: "funil_interesse_lead",
        title: "Definir interesse do lead",
        description: "Define o nível de interesse do lead (0 a 5).",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.move"],
        input: z.object({ ...leadId, ...shapeOf(interestSchema) }),
        method: "PATCH",
        path: "/[slug]/leads/[id]/interest",
        load: () => import("@/app/api/[slug]/leads/[id]/interest/route"),
    }),
]
