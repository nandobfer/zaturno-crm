import { z } from "zod"
import { criteriaOrderSchema, criterionInputSchema, criterionPatchSchema, garimpeiroSettingsPatchSchema, garimpeiroToggleSchema, reasonInputSchema, reasonPatchSchema } from "@/features/garimpeiro/schemas"
import { RUN_STATUSES } from "@/features/garimpeiro/constants"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Agente Garimpeiro da empresa (ZC-50): espelha `/api/{slug}/settings/garimpeiro/**` com as mesmas permissões e riscos
 * da rota. A aba global (Integrações › IA, `/ai/garimpeiro/**`) fica fora: o MCP não alcança rotas `/ai/**`. Nenhuma
 * ferramenta cria acesso; ligar/desligar e excluir critério são destrutivas (confirmação).
 */

const noInput = z.object({})
const criterionId = { criterionId: objectIdParam("Id do critério (campo id em garimpeiro_config_ler)") }

const SETTINGS = "/[slug]/settings/garimpeiro"
const settingsRoute = () => import("@/app/api/[slug]/settings/garimpeiro/route")

export const garimpeiroTools: McpToolDef[] = [
    routeTool({
        name: "garimpeiro_config_ler",
        title: "Configuração do Agente Garimpeiro",
        description:
            "Configuração do Agente Garimpeiro da empresa: se está ligado, critérios da empresa alvo ideal (nome, pontuação, arquivado, se já pontuou), total possível, pontuação mínima, coluna de destino, responsável, ação da desqualificação, os motores de busca da configuração global (motoresBusca: principal e reservas na ordem das tentativas, cada um com pronto; Nativo = busca do próprio modelo) e o que falta para ligar. Tela: /{empresa}/configuracoes/garimpeiro.",
        dominio: "garimpeiro",
        risco: "read",
        permissoes: ["garimpeiro.view"],
        input: noInput,
        method: "GET",
        path: SETTINGS,
        load: settingsRoute,
    }),
    routeTool({
        name: "garimpeiro_config_alterar",
        title: "Alterar a configuração do Agente Garimpeiro",
        description: "Grava a pontuação mínima, a coluna de destino (chave de coluna de andamento, ver funil_quadro_ler), o responsável padrão (null = sem responsável) e a ação da desqualificação (perdido, mover com a coluna, manter). Só os campos enviados mudam. Exige acesso a todas as filiais.",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object(shapeOf(garimpeiroSettingsPatchSchema)),
        method: "PATCH",
        path: SETTINGS,
        load: settingsRoute,
    }),
    routeTool({
        name: "garimpeiro_situacao_alterar",
        title: "Ligar ou desligar o Agente Garimpeiro",
        description: "Liga ou desliga o Agente Garimpeiro na empresa (ele passa a cadastrar empresas da web como clientes e leads). Ligar falha (422) com o que falta: critério ativo, mínima, coluna de destino, plano ou o agente desligado nas Integrações.",
        dominio: "garimpeiro",
        risco: "destructive",
        permissoes: ["garimpeiro.configure"],
        input: z.object(shapeOf(garimpeiroToggleSchema)),
        method: "POST",
        path: `${SETTINGS}/toggle`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/toggle/route"),
    }),
    routeTool({
        name: "garimpeiro_criterio_criar",
        title: "Criar critério da empresa alvo ideal",
        description: "Cadastra um critério (nome, descrição opcional e pontuação maior que 0). Não há limite de critérios.",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object(shapeOf(criterionInputSchema)),
        method: "POST",
        path: `${SETTINGS}/criteria`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/criteria/route"),
    }),
    routeTool({
        name: "garimpeiro_criterio_alterar",
        title: "Alterar critério",
        description: "Altera nome, descrição ou pontuação do critério, ou arquiva/reativa (arquivado).",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object({ ...criterionId, ...shapeOf(criterionPatchSchema) }),
        method: "PATCH",
        path: `${SETTINGS}/criteria/[criterionId]`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/criteria/[criterionId]/route"),
    }),
    routeTool({
        name: "garimpeiro_criterio_excluir",
        title: "Excluir critério",
        description: "Exclui o critério (irreversível). Critério que já pontuou empresas não pode ser excluído (409 CRITERION_IN_USE): arquive com garimpeiro_criterio_alterar.",
        dominio: "garimpeiro",
        risco: "destructive",
        permissoes: ["garimpeiro.configure"],
        input: z.object(criterionId),
        method: "DELETE",
        path: `${SETTINGS}/criteria/[criterionId]`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/criteria/[criterionId]/route"),
    }),
    routeTool({
        name: "garimpeiro_criterios_ordenar",
        title: "Reordenar critérios",
        description: "Nova ordem de exibição dos critérios (lista completa dos ids).",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object(shapeOf(criteriaOrderSchema)),
        method: "PUT",
        path: `${SETTINGS}/criteria/order`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/criteria/order/route"),
    }),
    routeTool({
        name: "garimpeiro_motivos_listar",
        title: "Motivos de desqualificação",
        description: "Motivos de desqualificação da empresa (texto, origem, quantas empresas barrou e se está arquivado).",
        dominio: "garimpeiro",
        risco: "read",
        permissoes: ["garimpeiro.view"],
        input: noInput,
        method: "GET",
        path: `${SETTINGS}/reasons`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/reasons/route"),
        request: () => ({ query: { arquivados: "1" } }),
    }),
    routeTool({
        name: "garimpeiro_motivo_criar",
        title: "Cadastrar motivo de desqualificação",
        description:
            "Cria um motivo de desqualificação para o Agente Garimpeiro evitar empresas parecidas. Use ao configurar o agente, antes de existir empresa desqualificada. O texto é gravado como a pessoa escreveu (não passa pela redação da IA). Texto repetido de um motivo ativo → 409 REASON_ALREADY_EXISTS.",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object(shapeOf(reasonInputSchema)),
        method: "POST",
        path: `${SETTINGS}/reasons`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/reasons/route"),
    }),
    routeTool({
        name: "garimpeiro_motivo_alterar",
        title: "Alterar, arquivar ou reativar motivo",
        description:
            "Altera o texto e/ou arquiva/reativa um motivo de desqualificação. Editar o texto atualiza também os leads já barrados por ele. Arquivar (o agente deixa de usar) não devolve as empresas já barradas. Texto repetido de outro motivo ativo → 409 REASON_ALREADY_EXISTS.",
        dominio: "garimpeiro",
        risco: "write",
        permissoes: ["garimpeiro.configure"],
        input: z.object({ reasonId: objectIdParam("Id do motivo"), ...shapeOf(reasonPatchSchema) }),
        method: "PATCH",
        path: `${SETTINGS}/reasons/[reasonId]`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/reasons/[reasonId]/route"),
    }),
    routeTool({
        name: "garimpeiro_desqualificados_listar",
        title: "Leads desqualificados",
        description: "Leads trazidos pelo Agente Garimpeiro que foram desqualificados (cliente, motivo, ação, quem e quando).",
        dominio: "garimpeiro",
        risco: "read",
        permissoes: ["garimpeiro.view"],
        input: noInput,
        method: "GET",
        path: `${SETTINGS}/disqualified`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/disqualified/route"),
    }),
    routeTool({
        name: "garimpeiro_execucoes_listar",
        title: "Execuções do Agente Garimpeiro",
        description: "Histórico paginado das execuções na empresa (situação, resultado, empresa entregue, motivo da recusa, duração). Filtro por situação.",
        dominio: "garimpeiro",
        risco: "read",
        permissoes: ["garimpeiro.view"],
        input: z.object({
            page: z.number().int().min(1).optional().describe("Página (1 = mais recentes)"),
            pageSize: z.number().int().min(1).max(100).optional(),
            status: z.enum(RUN_STATUSES).optional().describe("na_fila, executando, concluida, recusada ou erro"),
        }),
        method: "GET",
        path: `${SETTINGS}/runs`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/runs/route"),
    }),
    routeTool({
        name: "garimpeiro_execucao_detalhar",
        title: "Detalhe de uma execução",
        description: "Candidatas avaliadas com a pontuação por critério (e a fonte: JEV ou modelo), descartes, empresa entregue, consumo e passos.",
        dominio: "garimpeiro",
        risco: "read",
        permissoes: ["garimpeiro.view"],
        input: z.object({ runId: objectIdParam("Id da execução") }),
        method: "GET",
        path: `${SETTINGS}/runs/[runId]`,
        load: () => import("@/app/api/[slug]/settings/garimpeiro/runs/[runId]/route"),
    }),
]
