import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { memoryInputSchema } from "@/features/ai/schemas"
import { cardInputSchema, salesAgentSectionSchema, toggleSchema as salesAgentToggleSchema } from "@/features/sales-agent/schemas"
import { affinityInputSchema, affinityPatchSchema, settingsPatchSchema, toggleSchema as classificadorToggleSchema } from "@/features/classificador/schemas"
import { ASSISTANT_FAB_COLORS, ASSISTANT_NAME_MAX } from "@/features/assistant/constants"
import { AI_COST_AGENT_IDS, AI_COSTS_NO_COMPANY, aiCostsQuerySchema } from "@/features/ai/costs"
import { customTool, McpToolError, objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Configuração dos agentes (ZC-28): Agente Vendedor e Agente Classificador da empresa (espelham
 * `/api/{slug}/settings/sales-agent/**` e `/api/{slug}/settings/classificador/**`), as memórias globais do Agente Vendedor e o
 * nome e a cor do Agente Assistente. Os dois últimos são globais e vivem em rotas `/ai/**` (fora do MCP por guardar
 * provedor e modelo), então são ferramentas `custom` que chamam o MESMO serviço da tela e expõem só os campos liberados.
 */

const noInput = z.object({})
const memoryId = { id: z.string().trim().min(1).max(100).describe("Id da memória (campo id da lista)") }
const familia = { familia: z.string().trim().min(1).max(120).describe("Família (valor do atributo de família, como na lista de fichas)") }
const documentId = { id: objectIdParam("Id do documento de conhecimento") }
const affinityId = { id: objectIdParam("Id do par de produtos afins") }

// ── Agente Vendedor (?secao=agente) ─────────────────────────────────────────

const salesAgentTools: McpToolDef[] = [
    routeTool({
        name: "agente_vendedor_config_ler",
        title: "Configuração do Agente Vendedor",
        description:
            "Configuração do Agente Vendedor da empresa por seção (geral, qualificacao, conhecimento, assuntos, oportunidades), se está ligado e o que falta para ligar. Exige acesso a todas as filiais. Tela: /{empresa}/configuracoes?secao=agente.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["sales_agent.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/sales-agent",
        load: () => import("@/app/api/[slug]/settings/sales-agent/route"),
    }),
    routeTool({
        name: "agente_vendedor_config_salvar",
        title: "Salvar configuração do Agente Vendedor",
        description:
            "Grava as seções enviadas da configuração do Agente Vendedor (cada seção substitui a atual por inteiro; as não enviadas não mudam). Leia antes com agente_vendedor_config_ler. Com o agente ligado, o nome é obrigatório (AGENT_NAME_REQUIRED).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object(shapeOf(salesAgentSectionSchema)),
        method: "PATCH",
        path: "/[slug]/settings/sales-agent",
        load: () => import("@/app/api/[slug]/settings/sales-agent/route"),
    }),
    routeTool({
        name: "agente_vendedor_situacao_alterar",
        title: "Ligar ou desligar o Agente Vendedor",
        description:
            "Liga ou desliga o Agente Vendedor da empresa (muda quem responde aos clientes no WhatsApp). Ligar falha com AGENT_MISSING_REQUIREMENTS se faltar algo. Desligar com conversas em andamento falha com AGENT_HAS_CONVERSATIONS e o total: conte à pessoa quantas conversas vão para o vendedor de cada cliente ou para o Bolsão e, só se ela concordar, repita com confirmarConversas: true.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["sales_agent.configure"],
        input: z.object({
            ativo: salesAgentToggleSchema.shape.ativo,
            confirmarConversas: z.boolean().optional().describe("Só depois de AGENT_HAS_CONVERSATIONS e do aceite da pessoa: as conversas em andamento vão para o vendedor de cada cliente ou para o Bolsão"),
        }),
        method: "POST",
        path: "/[slug]/settings/sales-agent/toggle",
        load: () => import("@/app/api/[slug]/settings/sales-agent/toggle/route"),
        // A confirmação específica da tela (o total de conversas) não é presumida: só vai com `confirmarConversas`.
        request: ({ ativo, confirmarConversas }) => ({ body: { ativo, ...(confirmarConversas ? { confirmar: true } : {}) } }),
    }),
    routeTool({
        name: "agente_vendedor_fichas_listar",
        title: "Fichas de conhecimento do Agente Vendedor",
        description: "Fichas de conhecimento por família de produtos (para que serve, quando indicar, diferenciais, perguntas frequentes e se está ativa).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["sales_agent.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/sales-agent/cards",
        load: () => import("@/app/api/[slug]/settings/sales-agent/cards/route"),
    }),
    routeTool({
        name: "agente_vendedor_ficha_salvar",
        title: "Salvar ficha de conhecimento",
        description: "Cria ou substitui a ficha de conhecimento de uma família de produtos (envie todos os campos).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object({ ...familia, ...shapeOf(cardInputSchema) }),
        method: "PUT",
        path: "/[slug]/settings/sales-agent/cards/[familia]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/cards/[familia]/route"),
    }),
    routeTool({
        name: "agente_vendedor_ficha_excluir",
        title: "Excluir ficha de conhecimento",
        description: "Exclui a ficha de conhecimento da família (irreversível).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["sales_agent.configure"],
        input: z.object(familia),
        method: "DELETE",
        path: "/[slug]/settings/sales-agent/cards/[familia]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/cards/[familia]/route"),
    }),
    routeTool({
        name: "agente_vendedor_documentos_listar",
        title: "Documentos de conhecimento do Agente Vendedor",
        description: "Documentos enviados para o Agente Vendedor ler (nome, situação da leitura e se está ativo). Enviar arquivo só pela tela.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["sales_agent.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/sales-agent/knowledge",
        load: () => import("@/app/api/[slug]/settings/sales-agent/knowledge/route"),
    }),
    routeTool({
        name: "agente_vendedor_documento_editar",
        title: "Ativar ou desativar documento de conhecimento",
        description: "Ativa ou desativa um documento de conhecimento do Agente Vendedor (trocar o arquivo só pela tela).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object({ ...documentId, ativo: z.boolean().describe("Documento ativo para o agente") }),
        method: "PATCH",
        path: "/[slug]/settings/sales-agent/knowledge/[id]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/knowledge/[id]/route"),
    }),
    routeTool({
        name: "agente_vendedor_documento_reprocessar",
        title: "Ler documento de novo",
        description: "Refaz a leitura de um documento de conhecimento que falhou.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object(documentId),
        method: "POST",
        path: "/[slug]/settings/sales-agent/knowledge/[id]/retry",
        load: () => import("@/app/api/[slug]/settings/sales-agent/knowledge/[id]/retry/route"),
    }),
    routeTool({
        name: "agente_vendedor_documento_excluir",
        title: "Excluir documento de conhecimento",
        description: "Exclui o documento de conhecimento e o que o agente aprendeu dele (irreversível).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["sales_agent.configure"],
        input: z.object(documentId),
        method: "DELETE",
        path: "/[slug]/settings/sales-agent/knowledge/[id]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/knowledge/[id]/route"),
    }),
    routeTool({
        name: "agente_vendedor_memorias_listar",
        title: "Memórias do Agente Vendedor (empresa)",
        description: "Memórias do Agente Vendedor nesta empresa (até 50 ativas).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["sales_agent.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/sales-agent/memories",
        load: () => import("@/app/api/[slug]/settings/sales-agent/memories/route"),
    }),
    routeTool({
        name: "agente_vendedor_memorias_criar",
        title: "Criar memória do Agente Vendedor (empresa)",
        description: "Guarda uma memória do Agente Vendedor nesta empresa. Com 50 ativas, falha com MEMORY_LIMIT: exclua uma antes.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object(shapeOf(memoryInputSchema)),
        method: "POST",
        path: "/[slug]/settings/sales-agent/memories",
        load: () => import("@/app/api/[slug]/settings/sales-agent/memories/route"),
    }),
    routeTool({
        name: "agente_vendedor_memorias_editar",
        title: "Editar memória do Agente Vendedor (empresa)",
        description: "Reescreve uma memória do Agente Vendedor nesta empresa.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["sales_agent.configure"],
        input: z.object({ ...memoryId, ...shapeOf(memoryInputSchema) }),
        method: "PATCH",
        path: "/[slug]/settings/sales-agent/memories/[id]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/memories/[id]/route"),
    }),
    routeTool({
        name: "agente_vendedor_memoria_excluir",
        title: "Excluir memória do Agente Vendedor (empresa)",
        description: "Exclui uma memória do Agente Vendedor nesta empresa (irreversível).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["sales_agent.configure"],
        input: z.object(memoryId),
        method: "DELETE",
        path: "/[slug]/settings/sales-agent/memories/[id]",
        load: () => import("@/app/api/[slug]/settings/sales-agent/memories/[id]/route"),
    }),
]

// ── Memórias globais do Agente Vendedor (todas as empresas) ─────────────────

const GLOBAL_MEMORY = { escopo: "global", companyId: null } as const

/**
 * Memória global vale para todas as empresas: só quem tem perfil sem restrição de empresa (`companyAccess: "all"`) e a
 * mesma permissão da rota `/api/ai/memories` (decisão do dono, ZC-28).
 */
function assertGlobalMemoryAccess(auth: AuthContext, permission: PermissionKey): void {
    if (auth.companyAccess !== "all" || !auth.can(permission)) {
        throw new McpToolError("As memórias globais do Agente Vendedor valem para todas as empresas: só um perfil sem restrição de empresa e com a integração de IA pode usá-las. Use as memórias da empresa.", "FORBIDDEN", 403)
    }
}

const memoryService = () => import("@/features/ai/server/agent-memory-service")

const globalMemoryTools: McpToolDef[] = [
    customTool({
        name: "agente_vendedor_memorias_globais_listar",
        title: "Memórias globais do Agente Vendedor",
        description: "Memórias do Agente Vendedor que valem para todas as empresas. Só para perfil sem restrição de empresa.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["integrations.ai.view"],
        input: noInput,
        execute: async (_input, { auth }) => {
            assertGlobalMemoryAccess(auth, "integrations.ai.view")
            return (await memoryService()).listAgentMemories(GLOBAL_MEMORY)
        },
    }),
    customTool({
        name: "agente_vendedor_memorias_globais_criar",
        title: "Criar memória global do Agente Vendedor",
        description: "Guarda uma memória do Agente Vendedor para todas as empresas. Com 50 ativas, falha com MEMORY_LIMIT. Só para perfil sem restrição de empresa.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["integrations.ai.edit"],
        input: z.object(shapeOf(memoryInputSchema)),
        execute: async (input, { auth }) => {
            assertGlobalMemoryAccess(auth, "integrations.ai.edit")
            return (await memoryService()).createAgentMemory(GLOBAL_MEMORY, input.texto as string, auth)
        },
    }),
    customTool({
        name: "agente_vendedor_memorias_globais_editar",
        title: "Editar memória global do Agente Vendedor",
        description: "Reescreve uma memória global do Agente Vendedor. Só para perfil sem restrição de empresa.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["integrations.ai.edit"],
        input: z.object({ ...memoryId, texto: memoryInputSchema.shape.texto }),
        execute: async (input, { auth }) => {
            assertGlobalMemoryAccess(auth, "integrations.ai.edit")
            return (await memoryService()).updateAgentMemory(GLOBAL_MEMORY, input.id as string, input.texto as string, auth)
        },
    }),
    customTool({
        name: "agente_vendedor_memoria_global_excluir",
        title: "Excluir memória global do Agente Vendedor",
        description: "Exclui uma memória global do Agente Vendedor (irreversível; vale para todas as empresas). Só para perfil sem restrição de empresa.",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["integrations.ai.edit"],
        input: z.object(memoryId),
        execute: async (input, { auth }) => {
            assertGlobalMemoryAccess(auth, "integrations.ai.edit")
            await (await memoryService()).deleteAgentMemory(GLOBAL_MEMORY, input.id as string, auth)
            return { id: input.id }
        },
    }),
]

// ── Agente Classificador (?secao=classificador) ───────────────────────────────────

const { confirmar: _classInUseConfirm, ...classificadorSettingsShape } = shapeOf(settingsPatchSchema)
void _classInUseConfirm

const classificadorSettingsTools: McpToolDef[] = [
    routeTool({
        name: "classificador_config_ler",
        title: "Configuração do Agente Classificador",
        description: "Configuração do Agente Classificador da empresa (sinais e pesos, classes, recompra) e se está ligado. Exige acesso a todas as filiais. Tela: /{empresa}/configuracoes?secao=classificador.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["classificador.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/classificador",
        load: () => import("@/app/api/[slug]/settings/classificador/route"),
    }),
    routeTool({
        name: "classificador_config_salvar",
        title: "Salvar configuração do Agente Classificador",
        description:
            "Grava as seções enviadas (sinais, classes, recompra; cada uma substitui a atual). Com o Classificador ligado, a base é reclassificada. Remover classe usada por campanha em rascunho falha com CLASS_IN_USE: confirme com a pessoa e repita com removerFiltroCampanhas: true.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["classificador.configure"],
        input: z.object({ ...classificadorSettingsShape, removerFiltroCampanhas: z.boolean().optional().describe("Tira o filtro das classes removidas das campanhas em rascunho") }),
        method: "PATCH",
        path: "/[slug]/settings/classificador",
        load: () => import("@/app/api/[slug]/settings/classificador/route"),
        request: ({ removerFiltroCampanhas, ...rest }) => ({ body: { ...rest, ...(removerFiltroCampanhas ? { confirmar: true } : {}) } }),
    }),
    routeTool({
        name: "classificador_situacao_alterar",
        title: "Ligar ou desligar o Agente Classificador",
        description: "Liga ou desliga o Agente Classificador da empresa (indicações de recompra para os vendedores).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["classificador.configure"],
        input: z.object(shapeOf(classificadorToggleSchema)),
        method: "POST",
        path: "/[slug]/settings/classificador/toggle",
        load: () => import("@/app/api/[slug]/settings/classificador/toggle/route"),
    }),
    routeTool({
        name: "classificador_afinidades_listar",
        title: "Produtos afins do Classificador",
        description: "Pares de produtos afins cadastrados para o Classificador (com justificativa e situação).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["classificador.configure"],
        input: noInput,
        method: "GET",
        path: "/[slug]/settings/classificador/affinities",
        load: () => import("@/app/api/[slug]/settings/classificador/affinities/route"),
    }),
    routeTool({
        name: "classificador_afinidade_criar",
        title: "Criar par de produtos afins",
        description: "Cadastra um par de produtos afins (dois produtos diferentes e uma justificativa curta).",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["classificador.configure"],
        input: z.object(shapeOf(affinityInputSchema)),
        method: "POST",
        path: "/[slug]/settings/classificador/affinities",
        load: () => import("@/app/api/[slug]/settings/classificador/affinities/route"),
    }),
    routeTool({
        name: "classificador_afinidade_editar",
        title: "Ativar ou desativar par de produtos afins",
        description: "Ativa ou desativa um par de produtos afins.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["classificador.configure"],
        input: z.object({ ...affinityId, ...shapeOf(affinityPatchSchema) }),
        method: "PATCH",
        path: "/[slug]/settings/classificador/affinities/[id]",
        load: () => import("@/app/api/[slug]/settings/classificador/affinities/[id]/route"),
    }),
    routeTool({
        name: "classificador_afinidade_excluir",
        title: "Excluir par de produtos afins",
        description: "Exclui o par de produtos afins (irreversível).",
        dominio: "configuracoes",
        risco: "destructive",
        permissoes: ["classificador.configure"],
        input: z.object(affinityId),
        method: "DELETE",
        path: "/[slug]/settings/classificador/affinities/[id]",
        load: () => import("@/app/api/[slug]/settings/classificador/affinities/[id]/route"),
    }),
]

// ── Custos por agente de IA (ZC-63, global, só leitura) ────────────────────────

export const aiCostsToolInputSchema = z
    .object({
        de: z.iso.datetime({ offset: true, error: "Data inválida" }).optional().describe("Início do período (ISO 8601 com fuso). Sem ele, os últimos 30 dias"),
        ate: z.iso.datetime({ offset: true, error: "Data inválida" }).optional().describe("Fim do período (ISO 8601 com fuso). Sem ele, agora"),
        agente: z.enum(AI_COST_AGENT_IDS).optional().describe("Recorta um agente: atendente, assistente, garimpeiro, classificador, resumo, transcricao ou outros"),
        empresa: z
            .union([z.literal("sem-empresa"), z.string().regex(/^[a-f0-9]{24}$/i, "Empresa inválida")], { error: "Empresa inválida" })
            .optional()
            .describe("Recorta uma empresa: o id da empresa (24 caracteres) ou sem-empresa (chamadas sem empresa). As opções vêm em companyOptions"),
    })
    .strict()

const aiCostsTools: McpToolDef[] = [
    customTool({
        name: "ia_custos_por_agente",
        title: "Custos de IA por agente",
        description:
            "Custo de tabela (quanto as chamadas de IA custariam pagas por uso), custo efetivo (pelo plano de cobrança de cada chave) e economia, em US$ e R$, por agente (Atendente, Assistente, Garimpeiro, Classificador, Resumo, Transcrição), por dia e por provedor, modelo, chave/plano e empresa, com filtro opcional por empresa. Valores `null` são desconhecidos (nunca zero); `partial` indica totais parciais. Vale para todas as empresas. Tela: /administracao/integracoes/ia/custos.",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["integrations.ai.view"],
        input: aiCostsToolInputSchema,
        execute: async (input, { auth }) => {
            if (!auth.can("integrations.ai.view")) throw new McpToolError("O perfil desta pessoa não permite ver os custos de IA.", "FORBIDDEN", 403)
            const parsed = aiCostsQuerySchema.safeParse({ from: input.de ?? new Date(Date.now() - 30 * 86_400_000).toISOString(), to: input.ate, agent: input.agente, company: input.empresa === "sem-empresa" ? AI_COSTS_NO_COMPANY : input.empresa })
            if (!parsed.success) throw new McpToolError(parsed.error.issues[0]?.message ?? "Período inválido", "VALIDATION_ERROR", 400)
            const { computeAiCosts } = await import("@/features/ai-billing/server/usage-costs")
            return computeAiCosts(parsed.data)
        },
    }),
]

// ── Agente Assistente (global: só nome e cor) ───────────────────────────────

const aiSettings = () => import("@/features/ai/server/settings")

function assertAssistantSettingsAccess(auth: AuthContext, permission: PermissionKey): void {
    if (!auth.can(permission)) throw new McpToolError("O perfil desta pessoa não permite ver ou alterar a configuração do assistente.", "FORBIDDEN", 403)
}

/** O que a ferramenta pode gravar. A política de ferramentas, o provedor e o modelo ficam só na tela (decisão do dono). */
export const assistantConfigInputSchema = z
    .object({
        displayName: z.string().trim().min(1, "Informe o nome de exibição").max(ASSISTANT_NAME_MAX, `Até ${ASSISTANT_NAME_MAX} caracteres`).optional().describe("Nome de exibição do assistente"),
        fabColor: z.enum(ASSISTANT_FAB_COLORS).optional().describe("Cor do botão do assistente: black (preto) ou primary (cor primária da empresa)"),
    })
    .strict()

const assistantTools: McpToolDef[] = [
    customTool({
        name: "agente_assistente_config_ler",
        title: "Configuração do Agente Assistente",
        description:
            "Nome de exibição, cor do botão, se está ligado e, só para consulta, a entrega das ferramentas (sob demanda ou catálogo completo), as ferramentas desligadas e os ajustes de confirmação do assistente (vale para todas as empresas).",
        dominio: "configuracoes",
        risco: "read",
        permissoes: ["integrations.ai.view"],
        input: noInput,
        execute: async (_input, { auth }) => {
            assertAssistantSettingsAccess(auth, "integrations.ai.view")
            const { settings } = await (await aiSettings()).loadAiFeature("assistant")
            return { ligado: settings.enabled, displayName: settings.displayName, fabColor: settings.fabColor, entregaFerramentas: settings.toolLoading, disabledTools: settings.disabledTools, confirmationOverrides: settings.confirmationOverrides }
        },
    }),
    customTool({
        name: "agente_assistente_config_salvar",
        title: "Alterar nome e cor do Agente Assistente",
        description: "Altera o nome de exibição e/ou a cor do botão do assistente (vale para todas as empresas). Ferramentas e confirmações só pela tela de Integrações.",
        dominio: "configuracoes",
        risco: "write",
        permissoes: ["integrations.ai.edit"],
        input: assistantConfigInputSchema,
        execute: async (input, { auth }) => {
            assertAssistantSettingsAccess(auth, "integrations.ai.edit")
            const { loadAiFeature, saveAiFeature } = await aiSettings()
            const { settings } = await loadAiFeature("assistant")
            const next = { ...settings, ...(input.displayName !== undefined ? { displayName: input.displayName } : {}), ...(input.fabColor !== undefined ? { fabColor: input.fabColor } : {}) }
            const saved = await saveAiFeature("assistant", next, { userId: auth.userId, authId: auth.authId })
            return { displayName: saved.settings.displayName, fabColor: saved.settings.fabColor }
        },
    }),
]

export const agentesTools: McpToolDef[] = [...salesAgentTools, ...globalMemoryTools, ...classificadorSettingsTools, ...assistantTools, ...aiCostsTools]
