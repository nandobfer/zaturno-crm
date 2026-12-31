import {retryMetaSchema} from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { z } from "zod"
import { webConnectionTestSchema, webConnectionUpdateSchema } from "@/features/marketing/conversions/destinations/meta-web/schemas"
import { connectionRevisionSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

const META = "/[slug]/marketing/meta-ads/connections"
const CONVERSION = "/[slug]/leads/[id]/marketing/conversions/[conversionId]"
const connectionId = { connectionId: objectIdParam("Id do vínculo (marketing_meta_web_listar)") }
const conversionId = { id: objectIdParam("Id do lead"), conversionId: objectIdParam("Id da conversão") }

/** Meta Ads para sites e eventos do CRM (ZC-99). Credencial, revogação, canal do resultado e conferência ficam só na tela. */
export const marketingMetaWebTools: McpToolDef[] = [
    routeTool({
        name: "marketing_meta_web_listar",
        title: "Vínculos da Meta Ads",
        description:
            "Vínculos da empresa que enviam à Meta os formulários do site e os eventos do CRM: ativos, sites, Pixel, modo (simulacao, transmissao, pausado, revogado), verificação, eventos ligados e pendencias para ativar. Resultados de conversas do WhatsApp ficam em marketing_meta_whatsapp_listar. Tela: /{empresa}/configuracoes/marketing/meta-ads.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: META,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/route"),
    }),
    routeTool({
        name: "marketing_meta_web_ler",
        title: "Vínculo da Meta Ads",
        description:
            "Um vínculo com a revisao usada para alterar, ativar e pausar. A credencial nunca é devolvida.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_meta_web_opcoes",
        title: "Opções do vínculo da Meta Ads",
        description:
            "Sites da empresa e eventos comerciais, com o evento da Meta sugerido para cada um. formulario = só sai por um vínculo que atenda o site; compra = só Purchase.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: `${META}/options`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/options/route"),
    }),
    routeTool({
        name: "marketing_meta_web_configurar",
        title: "Alterar vínculo da Meta Ads",
        description:
            "Altera nome, conta de anúncios, empresa, conjunto de dados, sites, semSite, Pixel e eventos de um vínculo existente. Envie todos os campos e a revisao lida. Trocar um ativo pausa a transmissão e exige verificar e ativar de novo. Cadastrar, trocar a credencial e revogar só na tela: nunca peça o token na conversa. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...connectionId, ...shapeOf(webConnectionUpdateSchema) }),
        method: "PATCH",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_meta_web_verificar",
        title: "Verificar vínculo da Meta Ads",
        description:
            "Confere na Meta a conta de anúncios, o conjunto de dados, a empresa dona, a associação entre eles, as permissões e o Pixel. Não ativa a transmissão; se algo não se confirmar, um vínculo ativo é pausado.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object(connectionId),
        method: "POST",
        path: `${META}/[connectionId]/verify`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/verify/route"),
    }),
    routeTool({
        name: "marketing_meta_web_diagnostico",
        title: "Diagnóstico do vínculo da Meta Ads",
        description:
            "Resultados dos últimos 30 dias por situação e os impedimentos mais comuns, com a orientação de cada um. Aceito = a Meta recebeu; não quer dizer atribuído ao anúncio.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]/diagnostics`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/diagnostics/route"),
    }),
    routeTool({
        name: "marketing_meta_web_simular",
        title: "Simular envio à Meta Ads",
        description:
            "Avalia uma conversão do lead para um vínculo, sem gravar nem enviar nada, e explica o que falta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...conversionId, conexaoId: connectionId.connectionId }),
        method: "POST",
        path: `${CONVERSION}/meta-ads/simulate`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta-ads/simulate/route"),
    }),
    routeTool({
        name: "marketing_meta_web_testar",
        title: "Enviar evento de teste à Meta Ads",
        description:
            "Envia um evento fictício, sem dados de clientes. Ele chega ao conjunto de dados real e pode contar na medição: explique isso e só envie ciente com o aceite da pessoa. O codigoTeste vem da aba Testar eventos do Gerenciador de Eventos: peça à pessoa, nunca invente. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(webConnectionTestSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/test`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/test/route"),
    }),
    routeTool({
        name: "marketing_meta_web_ativar",
        title: "Ativar transmissão à Meta Ads",
        description:
            "Passa a enviar à Meta os resultados a partir de agora; nada anterior é enviado. Só com pendencias vazias e a revisao lida. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/activate`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/activate/route"),
    }),
    routeTool({
        name: "marketing_meta_web_pausar",
        title: "Pausar transmissão à Meta Ads",
        description:
            "Interrompe novas transmissões do vínculo e preserva o histórico. Envie a revisao lida. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/pause`,
        load: () => import("@/app/api/[slug]/marketing/meta-ads/connections/[connectionId]/pause/route"),
    }),
    routeTool({
        name: "marketing_meta_web_reprocessar",
        title: "Reprocessar envio à Meta Ads",
        description:
            "Avalia de novo um envio bloqueado ou com falha (destinos com canal meta_web e podeReprocessar em marketing_conversao_ler). Informar o canal do resultado e conferir um resultado incerto são decisões da pessoa, só na tela.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...conversionId, ...retryMetaSchema.shape, deliveryId: objectIdParam("Id do destino em marketing_conversao_ler") }),
        method: "POST",
        path: `${CONVERSION}/meta/[deliveryId]/reprocess`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/[deliveryId]/reprocess/route"),
    }),
]
