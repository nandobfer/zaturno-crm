import { z } from "zod"
import { accountsSelectSchema, actionLocateSchema, deliveryQuerySchema, deliveryRetrySchema, deliveryValidateSchema, mappingActivateSchema, mappingCreateSchema, mappingPauseSchema, mappingUpdateSchema } from "@/features/marketing/google-ads/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Google Ads (ZC-98). Conectar ou reconectar uma conta cria acesso e acontece na tela do Google: não há ferramenta para
 * isso. Nenhuma devolve token, clique ou identificador do Google.
 */
const BASE = "/[slug]/marketing/google-ads"
const SCREEN = "Tela: /{empresa}/configuracoes/marketing/google-ads."
const connectionId = { connectionId: objectIdParam("Id da conexão, de marketing_google_situacao") }
const mappingId = { mappingId: objectIdParam("Id do vínculo, de marketing_google_situacao") }
const deliveryId = { deliveryId: objectIdParam("Id do envio, de marketing_google_envios_listar") }
const seeDeliveries = { dominio: "marketing", risco: "read", permissoes: ["marketing.view", "marketing.manage_sends"] } as const
const configure = { dominio: "marketing", risco: "destructive", permissoes: ["marketing.configure"] } as const
const manage = { dominio: "marketing", risco: "destructive", permissoes: ["marketing.manage_sends"] } as const

const accountsRoute = () => import("@/app/api/[slug]/marketing/google-ads/connections/[connectionId]/accounts/route")

export const marketingGoogleTools: McpToolDef[] = [
    routeTool({
        name: "marketing_google_situacao",
        title: "Google Ads da empresa",
        description: `Conexões, contas, ações de conversão e vínculos com os eventos comerciais, com a situação, o problema e a versao usada para alterar. Conectar uma conta só é possível na tela. ${SCREEN}`,
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.view", "marketing.configure", "marketing.manage_sends"],
        input: z.object({}),
        method: "GET",
        path: BASE,
        load: () => import("@/app/api/[slug]/marketing/google-ads/route"),
    }),
    routeTool({
        name: "marketing_google_contas_atualizar",
        title: "Atualizar contas do Google Ads",
        description: "Lê de novo no Google as contas e as ações de conversão de uma conexão. Não envia dado de contato.",
        ...configure,
        risco: "write",
        input: z.object(connectionId),
        method: "POST",
        path: `${BASE}/connections/[connectionId]/accounts`,
        load: accountsRoute,
    }),
    routeTool({
        name: "marketing_google_contas_escolher",
        title: "Escolher contas do Google Ads",
        description: "Substitui a lista de contas usadas em uma conexão e lê as ações delas. Vínculos de uma conta retirada param de enviar.",
        ...configure,
        input: z.object({ ...connectionId, ...shapeOf(accountsSelectSchema) }),
        method: "PUT",
        path: `${BASE}/connections/[connectionId]/accounts`,
        load: accountsRoute,
    }),
    routeTool({
        name: "marketing_google_acao_localizar",
        title: "Localizar ação do Google Ads",
        description: "Procura uma ação de conversão pelo ID do Google Ads informado pela pessoa, confere no Google se ela serve e devolve o acaoId interno para o vínculo. Use quando a ação não aparece na lista ou há nomes iguais.",
        ...configure,
        risco: "write",
        input: z.object({ ...connectionId, ...shapeOf(actionLocateSchema) }),
        method: "POST",
        path: `${BASE}/connections/[connectionId]/actions`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/connections/[connectionId]/actions/route"),
    }),
    routeTool({
        name: "marketing_google_desconectar",
        title: "Desconectar conta Google",
        description: "Desconecta a conta Google e interrompe os envios dos vínculos dela. Reconectar só é possível na tela.",
        ...configure,
        input: z.object(connectionId),
        method: "DELETE",
        path: `${BASE}/connections/[connectionId]`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/connections/[connectionId]/route"),
    }),
    routeTool({
        name: "marketing_google_vinculo_criar",
        title: "Vincular evento ao Google Ads",
        description: "Liga um evento comercial, de uma origem, a uma ação de conversão. Nasce em simulação local: nada é enviado até validar um acontecimento e ativar. Prefira ações secundárias.",
        ...configure,
        input: z.object(shapeOf(mappingCreateSchema)),
        method: "POST",
        path: `${BASE}/mappings`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/mappings/route"),
    }),
    routeTool({
        name: "marketing_google_vinculo_alterar",
        title: "Alterar vínculo do Google Ads",
        description: "Muda a origem, a ação ou as conversões otimizadas. O envio é desligado até nova validação e ativação.",
        ...configure,
        input: z.object({ ...mappingId, ...shapeOf(mappingUpdateSchema) }),
        method: "PATCH",
        path: `${BASE}/mappings/[mappingId]`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/mappings/[mappingId]/route"),
    }),
    routeTool({
        name: "marketing_google_vinculo_ativar",
        title: "Ativar envio ao Google Ads",
        description: "Ativa o envio real de conversões do vínculo. Exige podeAtivar = true e acesso a todas as filiais e carteiras. Antes, mostre à pessoa a conta, a ação e se ela é primária (pode mudar os lances).",
        ...manage,
        input: z.object({ ...mappingId, ...shapeOf(mappingActivateSchema) }),
        method: "POST",
        path: `${BASE}/mappings/[mappingId]/activate`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/mappings/[mappingId]/activate/route"),
    }),
    routeTool({
        name: "marketing_google_vinculo_pausar",
        title: "Pausar ou retomar vínculo",
        description: "Pausa o vínculo na hora ou o retoma. O que acontece durante a pausa não é recuperado. Retomar um envio real vale como uma nova ativação.",
        ...manage,
        permissoes: ["marketing.manage_sends", "marketing.configure"],
        input: z.object({ ...mappingId, ...shapeOf(mappingPauseSchema) }),
        method: "POST",
        path: `${BASE}/mappings/[mappingId]/pause`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/mappings/[mappingId]/pause/route"),
    }),
    routeTool({
        name: "marketing_google_envios_listar",
        title: "Envios ao Google Ads",
        description: "Acontecimentos simulados, validados ou enviados, com a situação, o motivo e o que pode ser feito. modo simulacao = só no CRM; validacao_externa = conferido pelo Google sem registrar; transmissao = envio real. Processado não quer dizer atribuído a um anúncio.",
        ...seeDeliveries,
        input: z.object(shapeOf(deliveryQuerySchema)),
        method: "GET",
        path: `${BASE}/deliveries`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/deliveries/route"),
    }),
    routeTool({
        name: "marketing_google_envio_ler",
        title: "Diagnóstico do envio",
        description: "Um envio ao Google Ads com os impedimentos, os avisos e as tentativas.",
        ...seeDeliveries,
        input: z.object(deliveryId),
        method: "GET",
        path: `${BASE}/deliveries/[deliveryId]`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/deliveries/[deliveryId]/route"),
    }),
    routeTool({
        name: "marketing_google_envio_validar",
        title: "Validar acontecimento com o Google",
        description: "Manda os dados de um acontecimento para o Google conferir, sem registrar conversão. Os dados saem do CRM: mostre à pessoa a conta e a ação de validacao, em marketing_google_envio_ler; se o vínculo mudar, a validação é recusada. O resultado aparece em marketing_google_envio_ler.",
        ...manage,
        input: z.object({ ...deliveryId, ...shapeOf(deliveryValidateSchema) }),
        method: "POST",
        path: `${BASE}/deliveries/[deliveryId]/validate`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/deliveries/[deliveryId]/validate/route"),
    }),
    routeTool({
        name: "marketing_google_envio_repetir",
        title: "Repetir envio ao Google Ads",
        description: "Avalia ou envia de novo um acontecimento com podeRepetir = true. Informe a tentativa exibida em marketing_google_envio_ler. Se a situação for incerto, a pessoa precisa conferir antes no Google Ads que ele não chegou.",
        ...manage,
        input: z.object({ ...deliveryId, ...shapeOf(deliveryRetrySchema) }),
        method: "POST",
        path: `${BASE}/deliveries/[deliveryId]/retry`,
        load: () => import("@/app/api/[slug]/marketing/google-ads/deliveries/[deliveryId]/retry/route"),
    }),
]
