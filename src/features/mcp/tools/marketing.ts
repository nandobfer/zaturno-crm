import { z } from "zod"
import type { AuthContext } from "@/lib/auth/context"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { consentRegisterSchema, consentRevokeSchema, journeyQuerySchema, marketingSettingsPatchSchema, policyImpactSchema, policyUpdateSchema } from "@/features/marketing/schemas"
import { conversionQuerySchema, conversionSimulateSchema, eventCreateSchema, eventUpdateSchema } from "@/features/marketing/conversions/schemas"
import { customTool, McpToolError, objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"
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

/** Eventos comerciais e conversões (ZC-95), com a avaliação local. O envio ao Google Ads fica em `marketing-google-ads.ts`. */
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
        description: "Marcos comerciais reconhecidos na oportunidade, do mais recente para o mais antigo, com a situação e os impedimentos. A situação é a avaliação do CRM; os envios ao Google Ads ficam em destinos, no diagnóstico. Valores só para quem vê cotações.",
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
        description: "Uma conversão do lead com a origem publicitária autorizada, as revisões (cancelamento, reabertura e reconversão), as tentativas e, em destinos, a situação em cada ação do Google Ads.",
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

export const marketingTools: McpToolDef[] = [
    ...conversionTools,
    ...marketingSiteTools,
    ...marketingGoogleTools,
    routeTool({
        name: "marketing_jornada_ler",
        title: "Origem e jornada do lead",
        description:
            "Origem publicitária de um lead: aquisição, primeira e última origens conhecidas e as interações com anúncios, publicações e links de campanha do site (com site, meio, termo e conteúdo), da mais recente para a mais antiga (page e limit). Origem desconhecida não quer dizer orgânica; origem restrita = contato sem autorização válida. Não confundir com a campanha interna do CRM.",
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
