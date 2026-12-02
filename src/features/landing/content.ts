import { DEFAULT_AGENT_PAGES } from "./agent-pages-content"
import { DEFAULT_AGENTS_HIGHLIGHT } from "./agents-highlight-schema"
import type { LandingContent } from "./schemas"

/**
 * Conteúdo de FÁBRICA da página de apresentação (`/`, ZC-9). Os textos vigentes vêm da integração "Landing Page"
 * (ZC-14, versões publicadas em `landing_versions`); este conteúdo vale enquanto nada foi publicado, quando a leitura
 * falha e como ponto de partida do primeiro rascunho. Preços e benefícios dos planos vêm da integração "Planos".
 */
export const DEFAULT_LANDING_CONTENT: LandingContent = {
    seo: {
        titulo: "Zaturno CRM: venda mais pelo WhatsApp, com tudo organizado",
        descricao: "Atendimento, funil de vendas, campanhas e agenda da equipe num só lugar. Sua empresa com o próprio CRM, com a sua marca, pronto para usar.",
    },
    botoes: { testarAgora: "Testar agora", entrar: "Entrar", acessarMeusCrms: "Acessar meus CRMs" },
    inicio: {
        chamada: "CRM para quem vende todos os dias",
        titulo: "Transforme conversas em vendas,",
        destaque: "sem perder nenhum cliente.",
        subtitulo:
            "Atendimento pelo WhatsApp, funil de vendas, campanhas e a agenda da equipe no mesmo lugar. Saiba quem precisa de resposta, o que está para fechar e onde estão as próximas vendas.",
        destaques: [
            { id: "destaque-1", texto: "Pronto para usar em minutos" },
            { id: "destaque-2", texto: "Com a cara da sua empresa" },
            { id: "destaque-3", texto: "Para equipes de qualquer tamanho" },
        ],
    },
    recursos: {
        rotuloMenu: "Recursos",
        chamada: "Recursos",
        titulo: "Tudo o que sua equipe precisa para vender mais",
        descricao: "Menos planilha e menos mensagem perdida. Mais tempo para conversar com quem compra.",
        itens: [
            { id: "recurso-1", icone: "message", titulo: "Atendimento num só lugar", texto: "Todas as conversas do WhatsApp da empresa reunidas, com quem está atendendo e o que falta responder." },
            { id: "recurso-2", icone: "kanban", titulo: "Funil de vendas visual", texto: "Acompanhe cada oportunidade da primeira conversa ao fechamento, arrastando os cartões entre as etapas." },
            { id: "recurso-3", icone: "megaphone", titulo: "Campanhas que vendem", texto: "Envie ofertas para os clientes certos e acompanhe quem respondeu, quem comprou e quem ainda espera." },
            { id: "recurso-4", icone: "bot", titulo: "Assistente de vendas 24 horas", texto: "Um assistente responde dúvidas, apresenta produtos e passa para a sua equipe na hora certa." },
            { id: "recurso-5", icone: "calendar", titulo: "Agenda e visitas", texto: "Compromissos, visitas e lembretes do dia de cada vendedor, sem esquecer nenhum retorno." },
            { id: "recurso-6", icone: "chart", titulo: "Resultados na palma da mão", texto: "Painéis simples mostram metas, vendas e desempenho da equipe para você decidir rápido." },
        ],
    },
    passos: {
        rotuloMenu: "Como funciona",
        chamada: "Como funciona",
        titulo: "Comece a vender melhor em três passos",
        itens: [
            { id: "passo-1", titulo: "Crie sua conta", texto: "Cadastre-se em poucos minutos, sem instalar nada." },
            { id: "passo-2", titulo: "Deixe com a sua cara", texto: "Coloque o logo e as cores da empresa e convide a equipe." },
            { id: "passo-3", titulo: "Venda com tudo organizado", texto: "Atenda, acompanhe o funil e veja os resultados no mesmo lugar." },
        ],
    },
    planos: {
        rotuloMenu: "Planos",
        chamada: "Planos",
        titulo: "Escolha o plano ideal para a sua empresa",
        descricao: "Comece pelo que faz sentido hoje e mude quando a equipe crescer.",
        rotuloDestaque: "Mais escolhido",
    },
    convite: {
        titulo: "Pronto para vender mais?",
        texto: "Organize o atendimento, acompanhe cada oportunidade e veja sua equipe vender com mais confiança.",
    },
    rodape: { frase: "O CRM que acompanha cada venda, da conversa ao fechamento." },
    secoes: [
        { id: "recursos", visivel: true },
        { id: "como-funciona", visivel: true },
        { id: "planos", visivel: true },
        { id: "convite", visivel: true },
    ],
    particulas: { redeNoInicio: true },
    agentes: DEFAULT_AGENT_PAGES,
    destaqueAgentes: DEFAULT_AGENTS_HIGHLIGHT,
}

/** Textos fixos (rótulos de regra, fora da integração). */
export const LANDING_FIXED_TEXT = {
    terms: "Termos de uso",
    privacy: "Política de privacidade",
    dataDeletion: "Exclusão de dados",
}
