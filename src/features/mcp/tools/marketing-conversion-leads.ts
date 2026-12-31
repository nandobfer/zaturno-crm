import { z } from "zod"
import {
    connectionRevisionSchema,
    connectionTestSchema,
    connectionUpdateSchema,
    metaSimulateSchema,
} from "@/features/marketing/conversions/destinations/meta-conversion-leads/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"
const CONVERSIONS = "/[slug]/leads/[id]/marketing/conversions"
const leadId = { id: objectIdParam("Id do lead") }
const META = "/[slug]/marketing/meta-conversion-leads/connections"
const connectionId = { connectionId: objectIdParam("Id do vínculo (marketing_conversion_leads_listar)") }
const conversionId = { ...leadId, conversionId: objectIdParam("Id da conversão") }

/** Meta — Formulários (ZC-101). A credencial, a comprovação e a conferência de um resultado incerto ficam só na tela. */
export const conversionLeadsTools: McpToolDef[] = [
    routeTool({
        name: "marketing_conversion_leads_listar",
        title: "Vínculos da Meta — Formulários",
        description:
            "Vínculos da empresa para devolver à Meta os resultados de formulários instantâneos: ativos, modo (simulacao, transmissao, pausado), verificação, eventos ligados e pendencias para ativar. Tela: /{empresa}/configuracoes/marketing/formularios-meta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"],
        input: z.object({}),
        method: "GET",
        path: META,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_ler",
        title: "Vínculo da Meta — Formulários",
        description: "Um vínculo com a revisao usada para alterar, ativar e pausar. A credencial nunca é devolvida.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_opcoes",
        title: "Opções do vínculo da Meta — Formulários",
        description: "Formulários ativos da empresa e eventos comerciais compatíveis com cada evento da Meta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: `${META}/options`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/options/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_configurar",
        title: "Alterar vínculo da Meta — Formulários",
        description:
            "Altera nome, formulários, conjunto de dados e estágios em ordem, começando pela criação do lead, de um vínculo existente. Envie todos os campos e a revisao lida. Trocar um ativo pausa a transmissão e exige verificar, testar e ativar de novo. Cadastrar um vínculo ou trocar a credencial só na tela: nunca peça o token na conversa. Exige acesso a todas as filiais e carteiras.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...connectionId, ...shapeOf(connectionUpdateSchema) }),
        method: "PATCH",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_diagnostico",
        title: "Diagnóstico do vínculo da Meta — Formulários",
        description:
            "Marcos dentro da retenção por situação e os impedimentos mais comuns, com a orientação de cada um. Aceito = a Meta recebeu; não quer dizer atribuído ao anúncio.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]/diagnostics`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/diagnostics/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_verificar",
        title: "Verificar vínculo da Meta — Formulários",
        description:
            "Confere na Meta o acesso ao conjunto de dados e verifica os eventos e formulários. Não ativa a transmissão; se algo não se confirmar, um vínculo ativo é pausado.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/verify`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/verify/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_simular",
        title: "Simular envio à Meta — Formulários",
        description: "Avalia uma conversão do lead para um vínculo, sem gravar nem enviar nada, e explica o que falta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...conversionId, ...shapeOf(metaSimulateSchema) }),
        method: "POST",
        path: `${CONVERSIONS}/[conversionId]/meta-conversion-leads/simulate`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta-conversion-leads/simulate/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_testar",
        title: "Enviar evento de teste à Meta — Formulários",
        description:
            "Envia um evento de teste com recebimento de teste gerado na Meta e autorizado. Envie a revisao lida. O codigoTeste vem da aba Testar eventos do Gerenciador de Eventos: peça à pessoa, nunca invente. Exige acesso a todas as filiais e carteiras.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionTestSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/test`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/test/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_ativar",
        title: "Ativar transmissão à Meta — Formulários",
        description:
            "Passa a enviar à Meta os resultados comprovados a partir de agora; nada anterior é enviado. Só com pendencias vazias e a revisao lida. Exige acesso a todas as filiais e carteiras.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/activate`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/activate/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_pausar",
        title: "Pausar transmissão à Meta — Formulários",
        description: "Interrompe novas transmissões do vínculo e preserva o histórico. Envie a revisao lida. Exige acesso a todas as filiais e carteiras.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/pause`,
        load: () => import("@/app/api/[slug]/marketing/meta-conversion-leads/connections/[connectionId]/pause/route"),
    }),
    routeTool({
        name: "marketing_conversion_leads_reprocessar",
        title: "Reprocessar envio à Meta — Formulários",
        description:
            "Avalia de novo um envio bloqueado ou com falha (destinos com podeReprocessar em marketing_conversao_ler). Conferir um resultado incerto é decisão da pessoa, só na tela.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...conversionId, deliveryId: objectIdParam("Id do destino em marketing_conversao_ler") }),
        method: "POST",
        path: `${CONVERSIONS}/[conversionId]/meta/[deliveryId]/reprocess`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/[deliveryId]/reprocess/route"),
    }),
]
