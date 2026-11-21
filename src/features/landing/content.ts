/**
 * Textos da página de apresentação (`/`, ZC-9). Fonte única para o dono editar sem mexer nos componentes: linguagem de
 * marketing, sem termos técnicos. Preços e benefícios dos planos vêm da integração "Planos".
 */

export const LANDING_METADATA = {
    title: "Zaturno CRM: venda mais pelo WhatsApp, com tudo organizado",
    description:
        "Atendimento, funil de vendas, campanhas e agenda da equipe num só lugar. Sua empresa com o próprio CRM, com a sua marca, pronto para usar.",
}

export const LANDING_CTA = {
    signUp: "Testar agora",
    signIn: "Entrar",
    myCrms: "Acessar meus CRMs",
}

export const LANDING_NAV = [
    { id: "recursos", label: "Recursos" },
    { id: "como-funciona", label: "Como funciona" },
    { id: "planos", label: "Planos" },
] as const

export type LandingSectionId = (typeof LANDING_NAV)[number]["id"]

export const LANDING_HERO = {
    eyebrow: "CRM para quem vende todos os dias",
    title: "Transforme conversas em vendas,",
    highlight: "sem perder nenhum cliente.",
    subtitle:
        "Atendimento pelo WhatsApp, funil de vendas, campanhas e a agenda da equipe no mesmo lugar. Saiba quem precisa de resposta, o que está para fechar e onde estão as próximas vendas.",
    highlights: ["Pronto para usar em minutos", "Com a cara da sua empresa", "Para equipes de qualquer tamanho"],
}

export type LandingFeatureIcon = "message" | "kanban" | "megaphone" | "bot" | "calendar" | "chart"

export const LANDING_FEATURES = {
    eyebrow: "Recursos",
    title: "Tudo o que sua equipe precisa para vender mais",
    description: "Menos planilha e menos mensagem perdida. Mais tempo para conversar com quem compra.",
    items: [
        { icon: "message", title: "Atendimento num só lugar", text: "Todas as conversas do WhatsApp da empresa reunidas, com quem está atendendo e o que falta responder." },
        { icon: "kanban", title: "Funil de vendas visual", text: "Acompanhe cada oportunidade da primeira conversa ao fechamento, arrastando os cartões entre as etapas." },
        { icon: "megaphone", title: "Campanhas que vendem", text: "Envie ofertas para os clientes certos e acompanhe quem respondeu, quem comprou e quem ainda espera." },
        { icon: "bot", title: "Assistente de vendas 24 horas", text: "Um assistente responde dúvidas, apresenta produtos e passa para a sua equipe na hora certa." },
        { icon: "calendar", title: "Agenda e visitas", text: "Compromissos, visitas e lembretes do dia de cada vendedor, sem esquecer nenhum retorno." },
        { icon: "chart", title: "Resultados na palma da mão", text: "Painéis simples mostram metas, vendas e desempenho da equipe para você decidir rápido." },
    ] satisfies Array<{ icon: LandingFeatureIcon; title: string; text: string }>,
}

export const LANDING_STEPS = {
    eyebrow: "Como funciona",
    title: "Comece a vender melhor em três passos",
    items: [
        { title: "Crie sua conta", text: "Cadastre-se em poucos minutos, sem instalar nada." },
        { title: "Deixe com a sua cara", text: "Coloque o logo e as cores da empresa e convide a equipe." },
        { title: "Venda com tudo organizado", text: "Atenda, acompanhe o funil e veja os resultados no mesmo lugar." },
    ],
}

export const LANDING_PLANS = {
    eyebrow: "Planos",
    title: "Escolha o plano ideal para a sua empresa",
    description: "Comece pelo que faz sentido hoje e mude quando a equipe crescer.",
    featured: "Mais escolhido",
    /** O botão de cada plano ainda não contrata nada (ZC-9: decisão do dono). */
    inDevelopment: "Em desenvolvimento",
}

export const LANDING_FINAL_CTA = {
    title: "Pronto para vender mais?",
    text: "Organize o atendimento, acompanhe cada oportunidade e veja sua equipe vender com mais confiança.",
}

export const LANDING_FOOTER = {
    tagline: "O CRM que acompanha cada venda, da conversa ao fechamento.",
    terms: "Termos de uso",
    privacy: "Política de privacidade",
}
