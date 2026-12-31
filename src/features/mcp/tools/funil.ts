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
import { automationsSchema, columnInputSchema, createColumnSchema, reorderColumnsSchema } from "@/features/funnel/board-schemas"
import { TABLE_PAGE_SIZES, TABLE_SORT_HELP } from "@/features/funnel/utils/lead-table"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/** Funil de vendas (`funnel.*`): espelha `/api/{slug}/leads/**` e `/api/{slug}/funnel/**` (quadro da ZC-29). */

const leadId = { id: objectIdParam("Id do lead") }
const columnKey = { key: z.string().trim().min(1).max(40).describe("Chave da coluna do funil (a mesma que aparece em funil_quadro_ler; renomear não muda a chave)") }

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
            "Cards do funil por coluna (etapa) no escopo, com contagens, 'Em cotação' e desfechos. Filtros: busca, filial, campanha, responsável ('sem' = sem responsável), período de/ate, interesse mínimo, campanha encerrada e origem publicitária (origemMarketing, campanhaMarketing, formularioMarketing e tipoInteracao, que exigem marketing.view); ordenar por ordem do funil ou interesse.",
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
            `Visão Lista do funil, paginada: pagina (a partir de 1) e porPagina (${TABLE_PAGE_SIZES.join(", ")}; outro valor é ajustado ao mais próximo). Filtros do kanban mais etapa, tempo parado, cotação (com recortes nc* para 'não fechada'), janela e campos personalizados pedidos. Ordenação (ordem): ${TABLE_SORT_HELP} A resposta traz o total de leads do filtro: para só contar, use porPagina ${TABLE_PAGE_SIZES[0]} e leia o total.`,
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
            "Cria um lead manualmente: de um cliente da base (tipo=cliente) ou temporário com nome e WhatsApp (tipo=temporario). A etapa é obrigatória e precisa ser a chave de uma coluna que permita criação — consulte funil_quadro_ler antes (coluna inexistente → 400 COLUMN_NOT_FOUND; sem criação → 400 COLUMN_NOT_CREATABLE). Falha (409) se o cliente/contato já está no funil.",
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
            "Move o lead de coluna (etapa), marca como perdido (etapa=perdido com motivoPerda) ou reabre um lead perdido. As chaves das colunas mudam por empresa: consulte funil_quadro_ler antes. Exige justificativa quando o movimento foge da categorização automática; na conversão pode exigir a cotação aceita e os itens aceitos; voltar para uma coluna que cancela cotações exige confirmar `cancelarCotacoes`. Cada ação depende da permissão correspondente (mover, marcar perdido, reabrir).",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.move", "funnel.mark_lost", "funnel.reopen"],
        input: z.object({ ...leadId, ...shapeOf(moveLeadSchema) }),
        method: "PATCH",
        path: "/[slug]/leads/[id]/move",
        load: () => import("@/app/api/[slug]/leads/[id]/move/route"),
    }),
    routeTool({
        name: "funil_desqualificar_lead",
        title: "Desqualificar lead do Agente Garimpeiro",
        description:
            "Desqualifica um lead trazido pelo Agente Garimpeiro com um motivo existente (motivoId, ver garimpeiro_motivos_listar) ou novo (texto, até 200 caracteres). Aplica a ação configurada na empresa (Perdido, Mover para a coluna ou Manter) e barra empresas parecidas nas próximas execuções. Lead que não veio do agente → 422 LEAD_NOT_GARIMPADO.",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.move", "funnel.mark_lost"],
        input: z.object({
            ...leadId,
            motivoId: objectIdParam("Id do motivo de desqualificação existente").optional(),
            texto: z.string().trim().min(3).max(200).optional().describe("Motivo novo (quando não há motivoId)"),
        }),
        method: "POST",
        path: "/[slug]/leads/[id]/disqualify",
        load: () => import("@/app/api/[slug]/leads/[id]/disqualify/route"),
        request: ({ id, motivoId, texto }) => ({ params: { id }, body: motivoId ? { motivoId } : { texto } }),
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
    // ---- Quadro configurável (ZC-29) ----
    routeTool({
        name: "funil_quadro_ler",
        title: "Ler o quadro do funil",
        description:
            "Colunas do funil da empresa (chave, nome, cor, ícone, descrição, tipo, regras e selo de automação), a ordem do kanban e as automações (entrada, resposta do cliente e primeira cotação). Chame antes de mover, criar ou filtrar por etapa.",
        dominio: "funil",
        risco: "read",
        permissoes: ["funnel.view"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/funnel/board",
        load: () => import("@/app/api/[slug]/funnel/board/route"),
    }),
    routeTool({
        name: "funil_coluna_criar",
        title: "Criar coluna do funil",
        description: "Cria uma coluna de andamento no fim do kanban (ou logo depois de `afterKey`). A chave é gerada pelo servidor e nunca muda.",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.columns.edit"],
        input: z.object(shapeOf(createColumnSchema)),
        method: "POST",
        path: "/[slug]/funnel/columns",
        load: () => import("@/app/api/[slug]/funnel/columns/route"),
    }),
    routeTool({
        name: "funil_coluna_editar",
        title: "Editar coluna do funil",
        description:
            "Renomeia e edita cor, ícone, descrição e regras de uma coluna (ex.: 'renomeia a coluna X para Y'). A chave não muda, então nenhum lead, evento ou relatório é reescrito. Nas colunas de desfecho/venda as regras são ignoradas.",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.columns.edit"],
        input: z.object({ ...columnKey, ...shapeOf(columnInputSchema.partial()) }),
        method: "PATCH",
        path: "/[slug]/funnel/columns/[key]",
        load: () => import("@/app/api/[slug]/funnel/columns/[key]/route"),
    }),
    routeTool({
        name: "funil_colunas_reordenar",
        title: "Reordenar as colunas do funil",
        description: "Nova ordem completa das colunas do kanban (todas as chaves atuais; 409 se o conjunto mudou enquanto você organizava).",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.columns.edit"],
        input: z.object(shapeOf(reorderColumnsSchema)),
        method: "PUT",
        path: "/[slug]/funnel/columns/order",
        load: () => import("@/app/api/[slug]/funnel/columns/order/route"),
    }),
    routeTool({
        name: "funil_coluna_excluir",
        title: "Excluir coluna do funil",
        description:
            "Exclui uma coluna vazia e fora de uso. Recusa (409) quando a coluna é de desfecho/venda (papel fixo do funil), quando uma automação aponta para ela ou quando ainda tem leads — mova os leads antes.",
        dominio: "funil",
        risco: "destructive",
        permissoes: ["funnel.columns.edit"],
        input: z.object(columnKey),
        method: "DELETE",
        path: "/[slug]/funnel/columns/[key]",
        load: () => import("@/app/api/[slug]/funnel/columns/[key]/route"),
    }),
    routeTool({
        name: "funil_automacoes_editar",
        title: "Editar as automações do funil",
        description:
            "Aponta as automações para colunas de andamento: entrada (mensagem de número desconhecido e envio de campanha; obrigatória), resposta do cliente e primeira cotação (null desliga). Só avança na ordem do kanban e nunca converte.",
        dominio: "funil",
        risco: "write",
        permissoes: ["funnel.columns.edit"],
        input: z.object(shapeOf(automationsSchema)),
        method: "PUT",
        path: "/[slug]/funnel/automations",
        load: () => import("@/app/api/[slug]/funnel/automations/route"),
    }),
    routeTool({
        name: "funil_quadro_restaurar",
        title: "Restaurar o funil ao padrão",
        description:
            "Volta as colunas de fábrica (nome, cor, ícone, descrição, regras e ordem) e as automações ao padrão. Não apaga as colunas criadas pela pessoa: elas ficam no fim do kanban.",
        dominio: "funil",
        risco: "destructive",
        permissoes: ["funnel.columns.edit"],
        input: z.object({}),
        method: "POST",
        path: "/[slug]/funnel/restore",
        load: () => import("@/app/api/[slug]/funnel/restore/route"),
    }),
]
