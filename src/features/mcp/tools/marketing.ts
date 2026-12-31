import {retryMetaSchema} from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { consentRegisterSchema, consentRevokeSchema, journeyQuerySchema, marketingSettingsPatchSchema, policyImpactSchema, policyUpdateSchema } from "@/features/marketing/schemas"
import { conversionQuerySchema, conversionSimulateSchema, eventCreateSchema, eventUpdateSchema } from "@/features/marketing/conversions/schemas"
import { metaFormActiveSchema, metaFormConfigureSchema, metaFormSimulateSchema, metaReceiptQuerySchema } from "@/features/marketing/meta-lead-ads/schemas"
import { connectionRevisionSchema, connectionTestSchema, connectionUpdateSchema, metaSimulateSchema } from "@/features/marketing/conversions/destinations/meta-whatsapp/schemas"
import { customTool, McpToolError, objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"
import { conversionLeadsTools } from "./marketing-conversion-leads"
import { marketingMetaWebTools } from "./marketing-meta-web"
import { marketingGoogleTools } from "./marketing-google-ads"
import { marketingSiteTools } from "./marketing-sites"

/**
 * Marketing (ZC-93): origem publicitária e jornada do lead, autorização e privacidade do contato e configuração da
 * empresa (rotas reais), e a política global de prazos (`custom` sobre o serviço da tela, porque `/integrations/*` fica
 * fora das ferramentas de rota). Nenhuma devolve identificador de clique nem evidência técnica.
 */

const policyService = () => import("@/features/marketing/services/policy-service")

function assertPolicyAccess(auth: AuthContext, permission: PermissionKey): void {
    if (!auth.can(permission)) throw new McpToolError("O perfil desta pessoa não permite ver ou alterar os prazos de Marketing.", "FORBIDDEN", 403)
}

function parsed<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input)
    if (!result.success) throw new McpToolError(result.error.issues[0]?.message ?? "Prazos inválidos", "VALIDATION_ERROR", 400)
    return result.data
}

const contactId = { contactId: objectIdParam("Id do contato") }
const CONTACT = "/[slug]/contacts/[contactId]/marketing"
const consentsRoute = () => import("@/app/api/[slug]/contacts/[contactId]/marketing/consents/route")
const privacyRoute = () => import("@/app/api/[slug]/contacts/[contactId]/marketing/privacy/route")
const settingsRoute = () => import("@/app/api/[slug]/marketing/settings/route")

const EVENTS = "/[slug]/marketing/events"
const CONVERSIONS = "/[slug]/leads/[id]/marketing/conversions"
const eventId = { eventId: objectIdParam("Id do evento (marketing_eventos_listar)") }
const leadId = { id: objectIdParam("Id do lead") }
const eventsRoute = () => import("@/app/api/[slug]/marketing/events/route")
const eventRoute = () => import("@/app/api/[slug]/marketing/events/[eventId]/route")

/** Eventos comerciais e conversões (ZC-95), com a situação em cada destino. O envio ao Google Ads fica em `marketing-google-ads.ts`. */
const conversionTools: McpToolDef[] = [
    routeTool({
        name: "marketing_eventos_listar",
        title: "Eventos de conversão",
        description: "Eventos comerciais configurados pela empresa, com a regra em texto, a situação, o problema de mapeamento quando houver, a versao usada para alterar e as sugestões. Tela: /{empresa}/configuracoes/marketing/conversoes.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: EVENTS,
        load: eventsRoute,
    }),
    routeTool({
        name: "marketing_eventos_opcoes",
        title: "Opções dos eventos de conversão",
        description: "Colunas do funil e tipos de compromisso que um evento pode usar em referencia, com o motivo das indisponíveis.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: `${EVENTS}/options`,
        load: () => import("@/app/api/[slug]/marketing/events/options/route"),
    }),
    routeTool({
        name: "marketing_evento_ler",
        title: "Evento de conversão",
        description: "Configuração atual de um evento comercial.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object(eventId),
        method: "GET",
        path: `${EVENTS}/[eventId]`,
        load: eventRoute,
    }),
    routeTool({
        name: "marketing_evento_versoes",
        title: "Versões do evento de conversão",
        description: "Histórico de configuração do evento: regra, vigência e quem alterou.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object(eventId),
        method: "GET",
        path: `${EVENTS}/[eventId]/versions`,
        load: () => import("@/app/api/[slug]/marketing/events/[eventId]/versions/route"),
    }),
    routeTool({
        name: "marketing_evento_criar",
        title: "Criar evento de conversão",
        description: "Cria um evento comercial. Vale para os fatos dali em diante; nada anterior é recuperado. entrada_coluna e compromisso exigem referencia, de marketing_eventos_opcoes. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object(shapeOf(eventCreateSchema)),
        method: "POST",
        path: EVENTS,
        load: eventsRoute,
    }),
    routeTool({
        name: "marketing_evento_alterar",
        title: "Alterar evento de conversão",
        description: "Edita, ativa ou desativa um evento comercial, criando uma versão nova. Envie a versao lida em marketing_evento_ler e só os campos que mudam. Desativar bloqueia as conversões ainda não avaliadas. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...eventId, ...shapeOf(eventUpdateSchema) }),
        method: "PATCH",
        path: `${EVENTS}/[eventId]`,
        load: eventRoute,
    }),
    routeTool({
        name: "marketing_conversoes_listar",
        title: "Conversões do lead",
        description: "Marcos comerciais reconhecidos na oportunidade, do mais recente para o mais antigo, com a situação e os impedimentos. Simulado = avaliado só no CRM. destinos traz a situação em cada vínculo da Meta: aceito = a Meta recebeu, não quer dizer atribuído ao anúncio. Os envios ao Google Ads ficam em google, no diagnóstico (marketing_conversao_ler). Valores só para quem vê cotações.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...leadId, ...shapeOf(conversionQuerySchema) }),
        method: "GET",
        path: CONVERSIONS,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/route"),
    }),
    routeTool({
        name: "marketing_conversao_ler",
        title: "Diagnóstico da conversão",
        description: "Uma conversão do lead com a origem publicitária autorizada, as revisões (cancelamento, reabertura e reconversão), as tentativas, a situação em cada vínculo da Meta (destinos) e em cada ação do Google Ads (google).",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...leadId, conversionId: objectIdParam("Id da conversão") }),
        method: "GET",
        path: `${CONVERSIONS}/[conversionId]`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/route"),
    }),
    routeTool({
        name: "marketing_conversao_simular",
        title: "Simular conversão",
        description: "Avalia agora um evento sobre os registros reais do lead, sem gravar nem enviar nada: diz se o fato aconteceu, se já está no histórico e o que impede.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...leadId, ...shapeOf(conversionSimulateSchema) }),
        method: "POST",
        path: `${CONVERSIONS}/simulate`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/simulate/route"),
    }),
]

const LEAD_ADS = "/[slug]/marketing/meta-lead-ads"
const metaPageId = { id: objectIdParam("Id da página (marketing_meta_paginas_listar)") }
const metaFormId = { id: objectIdParam("Id do formulário (marketing_meta_formularios_listar)") }

/** Formulários instantâneos da Meta (ZC-96). Conectar página cria acesso: só pela tela. */
const leadAdsTools: McpToolDef[] = [
    routeTool({
        name: "marketing_meta_paginas_listar",
        title: "Páginas da Meta conectadas",
        description: "Páginas do Facebook/Instagram conectadas para receber formulários instantâneos, com o estado do acesso. Conectar uma página só é possível pela tela: /{empresa}/configuracoes/marketing/formularios-meta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: LEAD_ADS,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/route"),
    }),
    routeTool({
        name: "marketing_meta_pagina_verificar",
        title: "Verificar página da Meta",
        description: "Confere na Meta o acesso aos formulários e a assinatura da página.",
        dominio: "marketing",
        risco: "write",
        permissoes: ["marketing.configure"],
        input: z.object(metaPageId),
        method: "POST",
        path: `${LEAD_ADS}/pages/[id]/verify`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/pages/[id]/verify/route"),
    }),
    routeTool({
        name: "marketing_meta_pagina_sincronizar",
        title: "Atualizar formulários da página",
        description: "Relê na Meta os formulários da página e as perguntas deles.",
        dominio: "marketing",
        risco: "write",
        permissoes: ["marketing.configure"],
        input: z.object(metaPageId),
        method: "POST",
        path: `${LEAD_ADS}/pages/[id]/sync`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/pages/[id]/sync/route"),
    }),
    routeTool({
        name: "marketing_meta_pagina_desconectar",
        title: "Desconectar página da Meta",
        description: "Apaga o acesso da página, pausa os formulários dela e cancela os recebimentos que ainda não viraram oportunidade. Para voltar, é preciso conectar pela tela.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object(metaPageId),
        method: "DELETE",
        path: `${LEAD_ADS}/pages/[id]`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/pages/[id]/route"),
    }),
    routeTool({
        name: "marketing_meta_formularios_listar",
        title: "Formulários da Meta",
        description: "Formulários das páginas conectadas: ativo ou pausado, configurado, perguntas a revisar e pendências.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: `${LEAD_ADS}/forms`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/forms/route"),
    }),
    routeTool({
        name: "marketing_meta_formulario_ler",
        title: "Formulário da Meta",
        description: "Perguntas e caixas de autorização do formulário, configuração atual, versao usada para alterar e as opções de campos, colunas, filiais e vendedores.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object(metaFormId),
        method: "GET",
        path: `${LEAD_ADS}/forms/[id]`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/forms/[id]/route"),
    }),
    routeTool({
        name: "marketing_meta_formulario_configurar",
        title: "Configurar formulário da Meta",
        description: "Grava o mapeamento das perguntas, as caixas de autorização, a coluna, a filial e a distribuição. Substitui a configuração inteira: leia antes com marketing_meta_formulario_ler e envie a versao. Reprocessa o que esperava por correção. Exige acesso a todas as filiais e carteiras.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...metaFormId, ...shapeOf(metaFormConfigureSchema) }),
        method: "PUT",
        path: `${LEAD_ADS}/forms/[id]`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/forms/[id]/route"),
    }),
    routeTool({
        name: "marketing_meta_formulario_ativar",
        title: "Ativar ou pausar formulário da Meta",
        description: "Ativar passa a criar oportunidades com os envios dali em diante; pausar para de receber e mantém a configuração. Exige a versao lida.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...metaFormId, ...shapeOf(metaFormActiveSchema) }),
        method: "PUT",
        path: `${LEAD_ADS}/forms/[id]/active`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/forms/[id]/active/route"),
    }),
    routeTool({
        name: "marketing_meta_formulario_simular",
        title: "Simular formulário da Meta",
        description: "Mostra com respostas fictícias quais campos seriam preenchidos, a coluna, a filial e quem receberia. Não grava nada nem chama a Meta. Nunca use dados reais.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.configure"],
        input: z.object({ ...metaFormId, ...shapeOf(metaFormSimulateSchema) }),
        method: "POST",
        path: `${LEAD_ADS}/forms/[id]/simulate`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/forms/[id]/simulate/route"),
    }),
    routeTool({
        name: "marketing_meta_recebimentos_listar",
        title: "Recebimentos de formulários",
        description: "Envios recebidos, com a situação, o que falta corrigir e a oportunidade criada, sem as respostas da pessoa.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object(shapeOf(metaReceiptQuerySchema)),
        method: "GET",
        path: `${LEAD_ADS}/receipts`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/receipts/route"),
    }),
    routeTool({
        name: "marketing_meta_recebimento_recuperar",
        title: "Tentar de novo um recebimento",
        description: "Põe de volta na fila um recebimento pendente depois de corrigida a causa. Nunca cria outra oportunidade para o mesmo envio.",
        dominio: "marketing",
        risco: "write",
        permissoes: ["marketing.configure"],
        input: z.object({ id: objectIdParam("Id do recebimento (marketing_meta_recebimentos_listar)") }),
        method: "POST",
        path: `${LEAD_ADS}/receipts/[id]/retry`,
        load: () => import("@/app/api/[slug]/marketing/meta-lead-ads/receipts/[id]/retry/route"),
    }),
    routeTool({
        name: "marketing_formularios_listar",
        title: "Formulários que trouxeram leads",
        description: "Formulários da Meta dos leads que a pessoa alcança; o id serve ao filtro formularioMarketing de funil_listar_leads e funil_tabela_leads.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/marketing/forms",
        load: () => import("@/app/api/[slug]/marketing/forms/route"),
    }),
]

const META = "/[slug]/marketing/meta-whatsapp/connections"
const connectionId = { connectionId: objectIdParam("Id do vínculo (marketing_meta_whatsapp_listar)") }
const conversionId = { ...leadId, conversionId: objectIdParam("Id da conversão") }

/** Meta Ads — WhatsApp (ZC-100). A credencial, a comprovação e a conferência de um resultado incerto ficam só na tela. */
const metaWhatsAppTools: McpToolDef[] = [
    routeTool({
        name: "marketing_meta_whatsapp_listar",
        title: "Vínculos da Meta Ads — WhatsApp",
        description: "Vínculos da empresa para devolver à Meta os resultados de anúncios que abrem conversa no WhatsApp: ativos, modo (simulacao, transmissao, pausado), verificação, eventos ligados e pendencias para ativar. Tela: /{empresa}/configuracoes/marketing/meta-whatsapp.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: META,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_ler",
        title: "Vínculo da Meta Ads — WhatsApp",
        description: "Um vínculo com a revisao usada para alterar, ativar e pausar. A credencial nunca é devolvida.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_opcoes",
        title: "Opções do vínculo da Meta",
        description: "Números oficiais da empresa e eventos comerciais compatíveis com cada evento da Meta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure"],
        input: z.object({}),
        method: "GET",
        path: `${META}/options`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/options/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_configurar",
        title: "Alterar vínculo da Meta",
        description: "Altera nome, número, conta de anúncios, conjunto de dados e eventos de um vínculo existente. Envie todos os campos e a revisao lida. Trocar um ativo pausa a transmissão e exige verificar e ativar de novo. Cadastrar um vínculo ou trocar a credencial só na tela: nunca peça o token na conversa. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object({ ...connectionId, ...shapeOf(connectionUpdateSchema) }),
        method: "PUT",
        path: `${META}/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_diagnostico",
        title: "Diagnóstico do vínculo da Meta",
        description: "Marcos dos últimos 30 dias por situação e os impedimentos mais comuns, com a orientação de cada um. Aceito = a Meta recebeu; não quer dizer atribuído ao anúncio.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object(connectionId),
        method: "GET",
        path: `${META}/[connectionId]/diagnostics`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/diagnostics/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_verificar",
        title: "Verificar vínculo da Meta",
        description: "Confere na Meta o número, a conta do WhatsApp, o conjunto de dados, a conta de anúncios e as permissões. Não ativa a transmissão; se algo não se confirmar, um vínculo ativo é pausado.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object(connectionId),
        method: "POST",
        path: `${META}/[connectionId]/verify`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/verify/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_simular",
        title: "Simular envio à Meta",
        description: "Avalia uma conversão do lead para um vínculo, sem gravar nem enviar nada, e explica o que falta.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ ...conversionId, ...shapeOf(metaSimulateSchema) }),
        method: "POST",
        path: `${CONVERSIONS}/[conversionId]/meta/simulate`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/simulate/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_testar",
        title: "Enviar evento de teste à Meta",
        description: "Envia um evento de teste com clique fictício. Envie a revisao lida. O codigoTeste vem da aba Testar eventos do Gerenciador de Eventos: peça à pessoa, nunca invente. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionTestSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/test`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/test/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_ativar",
        title: "Ativar transmissão à Meta",
        description: "Passa a enviar à Meta os resultados comprovados a partir de agora; nada anterior é enviado. Só com pendencias vazias e a revisao lida. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/activate`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/activate/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_pausar",
        title: "Pausar transmissão à Meta",
        description: "Interrompe novas transmissões do vínculo e preserva o histórico. Envie a revisao lida. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...connectionId, ...shapeOf(connectionRevisionSchema) }),
        method: "POST",
        path: `${META}/[connectionId]/pause`,
        load: () => import("@/app/api/[slug]/marketing/meta-whatsapp/connections/[connectionId]/pause/route"),
    }),
    routeTool({
        name: "marketing_meta_whatsapp_reprocessar",
        title: "Reprocessar envio à Meta",
        description: "Avalia de novo um envio bloqueado ou com falha (destinos com podeReprocessar em marketing_conversao_ler). Comprovar em qual conversa o resultado aconteceu e conferir um resultado incerto são decisões da pessoa, só na tela.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.manage_sends"],
        input: z.object({ ...conversionId, ...retryMetaSchema.shape, deliveryId: objectIdParam("Id do destino em marketing_conversao_ler") }),
        method: "POST",
        path: `${CONVERSIONS}/[conversionId]/meta/[deliveryId]/reprocess`,
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/conversions/[conversionId]/meta/[deliveryId]/reprocess/route"),
    }),
]

import {dashboardSchema} from '@/features/marketing/dashboard/schemas'
const filters=shapeOf(dashboardSchema)
export const marketingTools: McpToolDef[] = [
    routeTool({name:"marketing_painel_consultar",title:"Consultar indicadores e tendências",description:"Consultar indicadores e tendências. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),method:"GET",path:"/[slug]/marketing/dashboard",load:()=>import("@/app/api/[slug]/marketing/dashboard/route")}),
    routeTool({name:"marketing_origens_comparar",title:"Comparar origens e campanhas",description:"Comparar origens e campanhas. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),method:"GET",path:"/[slug]/marketing/dashboard",load:()=>import("@/app/api/[slug]/marketing/dashboard/route")}),
    routeTool({name:"marketing_campanhas_com_vendas",title:"Campanhas com vendas",description:"Campanhas com vendas. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),request:input=>({query:{...input,vendas:'sim'}}),method:"GET",path:"/[slug]/marketing/dashboard",load:()=>import("@/app/api/[slug]/marketing/dashboard/route")}),
    routeTool({name:"marketing_leads_listar",title:"Leads de um indicador",description:"Leads de um indicador. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),method:"GET",path:"/[slug]/marketing/dashboard/leads",load:()=>import("@/app/api/[slug]/marketing/dashboard/leads/route")}),
    routeTool({name:"marketing_leads_sem_atendimento",title:"Leads abertos sem resposta do CRM",description:"Leads abertos sem resposta do CRM. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),request:input=>({query:{...input,indicador:'semAtendimento'}}),method:"GET",path:"/[slug]/marketing/dashboard/leads",load:()=>import("@/app/api/[slug]/marketing/dashboard/leads/route")}),
    routeTool({name:"marketing_envios_diagnosticar",title:"Diagnosticar entregas",description:"Diagnosticar entregas. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),method:"GET",path:"/[slug]/marketing/diagnostics",load:()=>import("@/app/api/[slug]/marketing/diagnostics/route")}),
    routeTool({name:"marketing_reconciliacoes_listar",title:"Conferências semanais",description:"Conferências semanais. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object(filters),method:"GET",path:"/[slug]/marketing/reconciliations",load:()=>import("@/app/api/[slug]/marketing/reconciliations/route")}),
    routeTool({name:"marketing_reconciliacao_ler",title:"Detalhar conferência semanal",description:"Detalhar conferência semanal. Informe período de entrada, escopo, moedas e lacunas. Aceite não comprova atribuição. Use os filtros disponíveis em options.",dominio:"marketing",risco:"read",permissoes:["marketing.view","funnel.view"],todasPermissoes:true,input:z.object({...filters,id:objectIdParam("Id da conferência")}),method:"GET",path:"/[slug]/marketing/reconciliations/[id]",load:()=>import("@/app/api/[slug]/marketing/reconciliations/[id]/route")}),

    ...conversionLeadsTools,
    ...leadAdsTools,
    ...conversionTools,
    ...metaWhatsAppTools,
    ...marketingMetaWebTools,
    ...marketingSiteTools,
    ...marketingGoogleTools,
    routeTool({
        name: "marketing_jornada_ler",
        title: "Origem e jornada do lead",
        description:
            "Origem publicitária de um lead: aquisição, primeira e última origens conhecidas e as interações com anúncios, publicações e links de campanha do site (com site, meio, termo e conteúdo), da mais recente para a mais antiga (page e limit). vinculoSite = conversa do WhatsApp confirmada pela referência do site; nulo = sem evidência de vínculo. Origem desconhecida não quer dizer orgânica; origem restrita = contato sem autorização válida. Não confundir com a campanha interna do CRM.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({ id: objectIdParam("Id do lead") }).extend(shapeOf(journeyQuerySchema)),
        method: "GET",
        path: "/[slug]/leads/[id]/marketing",
        load: () => import("@/app/api/[slug]/leads/[id]/marketing/route"),
    }),
    routeTool({
        name: "marketing_campanhas_listar",
        title: "Campanhas publicitárias",
        description: "Campanhas publicitárias dos leads que a pessoa alcança; inclui as que vieram só com o nome no link do site; o id serve ao filtro campanhaMarketing de funil_listar_leads e funil_tabela_leads. Não são as campanhas de WhatsApp do CRM (campanhas_listar).",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view"],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/marketing/campaigns",
        load: () => import("@/app/api/[slug]/marketing/campaigns/route"),
    }),
    routeTool({
        name: "marketing_config_ler",
        title: "Configuração do Marketing",
        description: "Configuração do Marketing da empresa: ligado ou não, disponibilidade no plano, finalidades habilitadas, textos de autorização com versões, prazos globais (só leitura) e a versão usada para alterar. Tela: /{empresa}/configuracoes/marketing.",
        dominio: "marketing",
        risco: "read",
        permissoes: [],
        input: z.object({}),
        method: "GET",
        path: "/[slug]/marketing/settings",
        load: settingsRoute,
    }),
    routeTool({
        name: "marketing_config_alterar",
        title: "Alterar a configuração do Marketing",
        description:
            "Liga ou desliga o Marketing da empresa, define as finalidades e os textos apresentados ao contato (mudar um texto cria uma versão nova). Envie a versao lida em marketing_config_ler. Ligar exige plano com Marketing, ao menos uma finalidade e o texto de cada uma. Exige acesso a todas as filiais.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure"],
        input: z.object(shapeOf(marketingSettingsPatchSchema)),
        method: "PATCH",
        path: "/[slug]/marketing/settings",
        load: settingsRoute,
    }),
    routeTool({
        name: "marketing_autorizacao_ler",
        title: "Autorização publicitária do contato",
        description: "Situação da autorização publicitária do contato em cada finalidade, validade, histórico das manifestações e o texto vigente com a versão usada para registrar.",
        dominio: "marketing",
        risco: "read",
        permissoes: [],
        input: z.object(contactId),
        method: "GET",
        path: `${CONTACT}/consents`,
        load: consentsRoute,
    }),
    routeTool({
        name: "marketing_manifestacao_registrar",
        title: "Registrar manifestação do contato",
        description:
            "Registra uma autorização ou recusa que o contato JÁ declarou de forma explícita, com a fonte, a data e a hora, a versão do texto apresentado e onde está a prova. Nunca deduza: clique em anúncio, mensagem recebida ou aceite de atendimento não são autorização. Só use com os dados informados pela pessoa; se faltar algum, pergunte.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.consent"],
        input: z.object({ ...contactId, ...shapeOf(consentRegisterSchema) }),
        method: "POST",
        path: `${CONTACT}/consents`,
        load: consentsRoute,
    }),
    routeTool({
        name: "marketing_autorizacao_revogar",
        title: "Revogar autorização do contato",
        description: "Encerra na hora a autorização publicitária do contato na finalidade. Para voltar a usar os dados é preciso uma nova manifestação dele.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.consent"],
        input: z.object({ ...contactId, ...shapeOf(consentRevokeSchema) }),
        method: "POST",
        path: `${CONTACT}/revoke`,
        load: () => import("@/app/api/[slug]/contacts/[contactId]/marketing/revoke/route"),
    }),
    routeTool({
        name: "marketing_privacidade_ler",
        title: "Dados publicitários do contato",
        description: "O que está guardado sobre a origem publicitária do contato: interações e as quantidades de evidências e manifestações.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.privacy"],
        input: z.object(contactId),
        method: "GET",
        path: `${CONTACT}/privacy`,
        load: privacyRoute,
    }),
    routeTool({
        name: "marketing_privacidade_excluir",
        title: "Eliminar dados publicitários do contato",
        description: "Apaga de forma irreversível as interações, as evidências e o contexto do anúncio nas mensagens do contato e encerra as autorizações. Conversas, leads, cotações e propostas não mudam.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.privacy"],
        input: z.object(contactId),
        method: "DELETE",
        path: `${CONTACT}/privacy`,
        load: privacyRoute,
    }),
    customTool({
        name: "marketing_prazos_ler",
        title: "Prazos globais de Marketing",
        description: "Prazos globais, em dias, da validade da autorização e da retenção de evidências, jornada e comprovantes, com a versão da política.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["integrations.marketing.view"],
        input: z.object({}),
        execute: async (_input, { auth }) => {
            assertPolicyAccess(auth, "integrations.marketing.view")
            return (await policyService()).getPolicyDto()
        },
    }),
    customTool({
        name: "marketing_prazos_simular",
        title: "Simular mudança dos prazos de Marketing",
        description: "Mostra, sem gravar, o efeito de novos prazos: o que é redução, quantos registros são afetados e quantos vencem na hora. Devolve a confirmacao exigida por marketing_prazos_alterar quando há redução.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["integrations.marketing.edit"],
        input: z.object(shapeOf(policyImpactSchema)),
        execute: async (input, { auth }) => {
            assertPolicyAccess(auth, "integrations.marketing.edit")
            const { versao, prazos } = parsed(policyImpactSchema, input)
            return (await policyService()).previewPolicy(versao, prazos)
        },
    }),
    customTool({
        name: "marketing_prazos_alterar",
        title: "Alterar os prazos globais de Marketing",
        description:
            "Altera os prazos de todas as empresas. Reduzir antecipa vencimentos e apaga dados sem volta: antes, use marketing_prazos_simular, mostre o impacto à pessoa e envie a confirmacao devolvida. Ampliar vale só para registros novos.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["integrations.marketing.edit"],
        input: z.object(shapeOf(policyUpdateSchema)),
        execute: async (input, { auth }) => {
            assertPolicyAccess(auth, "integrations.marketing.edit")
            return (await policyService()).updatePolicy(parsed(policyUpdateSchema, input), auth)
        },
    }),
]
