import { z } from "zod"
import { linkSchema } from "@/features/marketing/links/schemas"
import { buttonCreateSchema, buttonTestSchema, buttonUpdateSchema, formCreateSchema, formTestSchema, formUpdateSchema, pendingQuerySchema, siteCreateSchema, siteUpdateSchema } from "@/features/marketing/sites/schemas"
import { objectIdParam, routeTool, shapeOf, type McpToolDef } from "./define"

/**
 * Sites, formulários e links do Marketing (ZC-94). Nenhuma ferramenta emite, mostra, troca ou revoga a credencial
 * privada, nem mostra os dados enviados num formulário: isso fica só na tela. Também não há ferramenta que emita, consulte ou
 * use uma referência do WhatsApp (ZC-97).
 */
const SITES = "/[slug]/marketing/sites"
const SCREEN = "Tela: /{empresa}/configuracoes/marketing/sites."
const siteId = { siteId: objectIdParam("Id do site, de marketing_sites_listar") }
const formId = { ...siteId, formId: objectIdParam("Id do formulário, de marketing_sites_listar") }
const buttonId = { ...siteId, buttonId: objectIdParam("Id do botão, de marketing_sites_listar") }
const read = { dominio: "marketing", risco: "read", permissoes: ["marketing.view", "marketing.configure"] } as const
const configure = { dominio: "marketing", risco: "destructive", permissoes: ["marketing.configure"] } as const

const sitesRoute = () => import("@/app/api/[slug]/marketing/sites/route")
const siteRoute = () => import("@/app/api/[slug]/marketing/sites/[siteId]/route")

const { ativo: siteActive, ...siteEdit } = shapeOf(siteUpdateSchema)
const { versao } = siteEdit
const { ativo: buttonActive, ...buttonEdit } = shapeOf(buttonUpdateSchema)
const BUTTONS = `${SITES}/[siteId]/whatsapp-buttons`
const buttonRoute = () => import("@/app/api/[slug]/marketing/sites/[siteId]/whatsapp-buttons/[buttonId]/route")

export const marketingSiteTools: McpToolDef[] = [
    routeTool({
        name: "marketing_sites_listar",
        title: "Sites e formulários",
        description: `Sites que enviam formulários e conversas de WhatsApp ao CRM, com a situação da instalação, os formulários (mapeamento, filial, coluna, pendências), os botões de WhatsApp (número, mensagem, situação e conversas confirmadas) e o endereço do script. ${SCREEN}`,
        ...read,
        input: z.object({}),
        method: "GET",
        path: SITES,
        load: sitesRoute,
    }),
    routeTool({
        name: "marketing_site_diagnostico",
        title: "Diagnóstico do site",
        description: "Um site com a situação, o último problema relatado com a orientação de correção, a última comunicação do script e o último envio. Aguardando instalação = o script nunca falou com o CRM; aguardando formulário = o script funciona, mas nenhum envio foi confirmado. Cada botão de WhatsApp traz a própria situação; referência emitida sem conversa é normal, não é falha.",
        ...read,
        input: z.object(siteId),
        method: "GET",
        path: `${SITES}/[siteId]`,
        load: siteRoute,
    }),
    routeTool({
        name: "marketing_site_opcoes",
        title: "Destinos dos formulários e botões",
        description: "Filiais e colunas do funil que um formulário pode usar como destino, e os números de WhatsApp dos botões, com o motivo de um número não poder ser usado.",
        ...read,
        input: z.object({}),
        method: "GET",
        path: `${SITES}/options`,
        load: () => import("@/app/api/[slug]/marketing/sites/options/route"),
    }),
    routeTool({
        name: "marketing_site_criar",
        title: "Cadastrar site",
        description: `Cadastra um site com as origens autorizadas. Nasce sem receber: depois cadastre um formulário e ative com marketing_site_ativar. A credencial privada só é gerada pela pessoa, na tela. Exige acesso a todas as filiais. ${SCREEN}`,
        ...configure,
        input: z.object(shapeOf(siteCreateSchema)),
        method: "POST",
        path: SITES,
        load: sitesRoute,
    }),
    routeTool({
        name: "marketing_site_configurar",
        title: "Alterar site",
        description: "Altera o nome ou as origens autorizadas do site. Envie a versao lida. Tirar uma origem interrompe os envios que vêm dela.",
        ...configure,
        input: z.object({ ...siteId, ...siteEdit }),
        method: "PATCH",
        path: `${SITES}/[siteId]`,
        load: siteRoute,
    }),
    routeTool({
        name: "marketing_site_ativar",
        title: "Ativar ou pausar site",
        description: "Ativa ou pausa o recebimento de todos os formulários do site. Pausado, os envios são recusados e não são recuperados depois. Ativar exige o Marketing no plano.",
        ...configure,
        input: z.object({ ...siteId, versao: versao!, ativo: siteActive! }),
        method: "PATCH",
        path: `${SITES}/[siteId]`,
        load: siteRoute,
    }),
    routeTool({
        name: "marketing_formulario_criar",
        title: "Cadastrar formulário",
        description: "Cadastra um formulário do site, pausado: mapeamento dos campos, forma de confirmação do envio, filial e coluna inicial (de marketing_site_opcoes). Só envio com celular válido vira oportunidade sozinho.",
        ...configure,
        input: z.object({ ...siteId, ...shapeOf(formCreateSchema) }),
        method: "POST",
        path: `${SITES}/[siteId]/forms`,
        load: () => import("@/app/api/[slug]/marketing/sites/[siteId]/forms/route"),
    }),
    routeTool({
        name: "marketing_formulario_configurar",
        title: "Alterar formulário",
        description: "Altera, ativa ou pausa um formulário. Envie a versao lida e só os campos que mudam; o mapeamento, se enviado, vai completo.",
        ...configure,
        input: z.object({ ...formId, ...shapeOf(formUpdateSchema) }),
        method: "PATCH",
        path: `${SITES}/[siteId]/forms/[formId]`,
        load: () => import("@/app/api/[slug]/marketing/sites/[siteId]/forms/[formId]/route"),
    }),
    routeTool({
        name: "marketing_formulario_testar",
        title: "Testar formulário",
        description: "Confere com dados fictícios se um envio chegaria ao funil. Não grava nada, não cria oportunidade e não prova que o script está instalado.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.configure"],
        input: z.object({ ...formId, ...shapeOf(formTestSchema) }),
        method: "POST",
        path: `${SITES}/[siteId]/forms/[formId]/test`,
        load: () => import("@/app/api/[slug]/marketing/sites/[siteId]/forms/[formId]/test/route"),
    }),
    routeTool({
        name: "marketing_whatsapp_botao_criar",
        title: "Cadastrar botão de WhatsApp",
        description: "Cadastra um link de WhatsApp do site, pausado, com o número de destino (de marketing_site_opcoes) e a mensagem inicial. Liga a conversa à campanha que trouxe o visitante autorizado. O número precisa ser o mesmo do link do site.",
        ...configure,
        input: z.object({ ...siteId, ...shapeOf(buttonCreateSchema) }),
        method: "POST",
        path: BUTTONS,
        load: () => import("@/app/api/[slug]/marketing/sites/[siteId]/whatsapp-buttons/route"),
    }),
    routeTool({
        name: "marketing_whatsapp_botao_configurar",
        title: "Alterar botão de WhatsApp",
        description: "Altera o nome, o seletor, o número de destino ou a mensagem inicial de um botão. Envie a versao lida e só os campos que mudam. Trocar o número invalida as referências já emitidas para o anterior.",
        ...configure,
        input: z.object({ ...buttonId, ...buttonEdit }),
        method: "PATCH",
        path: `${BUTTONS}/[buttonId]`,
        load: buttonRoute,
    }),
    routeTool({
        name: "marketing_whatsapp_botao_ativar",
        title: "Ativar ou pausar botão de WhatsApp",
        description: "Ativa ou pausa a identificação das conversas de um botão. Pausado, o link do site continua funcionando, sem a origem. Ativar exige o Marketing no plano e o número disponível.",
        ...configure,
        input: z.object({ ...buttonId, versao: versao!, ativo: buttonActive! }),
        method: "PATCH",
        path: `${BUTTONS}/[buttonId]`,
        load: buttonRoute,
    }),
    routeTool({
        name: "marketing_whatsapp_botao_testar",
        title: "Testar botão de WhatsApp",
        description: "Monta a mensagem e o link com uma referência de exemplo, sem validade, e confere a configuração. Não grava, não envia e não abre o WhatsApp.",
        dominio: "marketing",
        risco: "read",
        permissoes: ["marketing.configure"],
        input: z.object({ ...buttonId, ...shapeOf(buttonTestSchema) }),
        method: "POST",
        path: `${BUTTONS}/[buttonId]/test`,
        load: () => import("@/app/api/[slug]/marketing/sites/[siteId]/whatsapp-buttons/[buttonId]/test/route"),
    }),
    routeTool({
        name: "marketing_pendencias_listar",
        title: "Recebimentos com pendência",
        description: "Envios de formulário que não viraram oportunidade, com a categoria, a próxima ação e a data de descarte. Não traz os dados enviados: a pessoa abre o recebimento na tela para ver ou resolver.",
        ...read,
        input: z.object(shapeOf(pendingQuerySchema)),
        method: "GET",
        path: "/[slug]/marketing/submissions",
        load: () => import("@/app/api/[slug]/marketing/submissions/route"),
    }),
    routeTool({
        name: "marketing_pendencia_reprocessar",
        title: "Reprocessar recebimento",
        description: "Tenta de novo um recebimento com pendência depois de corrigida a causa (filial, coluna ou cadastro). Pode criar um contato e uma oportunidade no funil.",
        dominio: "marketing",
        risco: "destructive",
        permissoes: ["marketing.configure", "funnel.create"],
        input: z.object({ submissionId: objectIdParam("Id do recebimento, de marketing_pendencias_listar") }),
        method: "POST",
        path: "/[slug]/marketing/submissions/[submissionId]/reprocess",
        load: () => import("@/app/api/[slug]/marketing/submissions/[submissionId]/reprocess/route"),
    }),
    routeTool({
        name: "marketing_link_gerar",
        title: "Gerar link de campanha",
        description: "Monta um link com os parâmetros de campanha, sem mudar os que já existem no destino. Em google e meta aceita as macros da plataforma ({campaignid}, {{campaign.name}}…); o Google não tem macro com o nome da campanha. Não grava nada. Tela: /{empresa}/configuracoes/marketing/links.",
        ...read,
        input: z.object(shapeOf(linkSchema)),
        method: "POST",
        path: "/[slug]/marketing/links",
        load: () => import("@/app/api/[slug]/marketing/links/route"),
    }),
]
