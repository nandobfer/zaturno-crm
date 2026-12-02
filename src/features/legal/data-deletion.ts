/**
 * Exclusão de conta e de dados (ZC-80, requisito de Tech Provider da Meta): o pedido é feito por e-mail e atendido pela
 * equipe do Zaturno; nada é apagado pelo app. Fonte ÚNICA do texto da seção "Excluir conta" (Meu perfil › Segurança) e
 * da página pública `/exclusao-de-dados`. Módulo PURO: tela e servidor.
 */

export const CONTACT_EMAIL = "contato@zaturno.com.br"

/** Prazo de atendimento do pedido, em dias (prazo da LGPD para a resposta ao titular). */
export const DATA_DELETION_DEADLINE_DAYS = 15

export const DATA_DELETION_SUBJECT = "Solicitação de exclusão de conta e dados"

export const DATA_DELETION_CONTENT = {
    titulo: "Excluir conta",
    tituloPagina: "Exclusão de conta e de dados",
    resumo:
        "Você pode pedir a exclusão da sua conta no Zaturno CRM a qualquer momento. Ao atender o pedido, apagamos todos os seus dados pessoais, exceto o que a lei nos obriga a guardar.",
    irreversivel: "A exclusão é definitiva: depois de concluída, a conta e os dados apagados não podem ser recuperados.",
    excluidos: [
        "Sua conta e o acesso (login com senha ou com o Google)",
        "Nome, e-mail, celular e foto do perfil",
        "Vínculos com empresas e filiais",
        "Tokens pessoais de acesso por agentes (MCP)",
        "Preferências da conta",
        "Conversas e memórias do agente assistente pessoal",
        "Progresso nos cursos",
    ],
    preservados: [
        "Registros de auditoria e de segurança exigidos por lei, pelo prazo legal (Marco Civil da Internet: 6 meses)",
        "Registros fiscais e de cobrança",
        "Os dados das empresas (clientes, conversas, negócios), que pertencem à empresa e não à pessoa; neles a autoria fica sem o seu nome",
    ],
    dono: "Se você criou uma empresa no Zaturno, informe no e-mail se deseja excluir também a empresa e todos os dados dela.",
    passos: [
        { titulo: "Abra Meu perfil › Segurança", texto: "Entre no Zaturno CRM e vá em Meu perfil › Segurança › Excluir conta." },
        {
            titulo: "Envie o pedido por e-mail",
            texto: `Use o botão "Solicitar exclusão por e-mail" ou escreva para ${CONTACT_EMAIL} a partir do e-mail cadastrado na sua conta, com o assunto "${DATA_DELETION_SUBJECT}".`,
        },
        { titulo: "Confirmamos a sua identidade", texto: "Respondemos pelo e-mail cadastrado na conta para confirmar que o pedido é seu." },
        {
            titulo: "Excluímos os seus dados",
            texto: `Atendemos o pedido em até ${DATA_DELETION_DEADLINE_DAYS} dias e avisamos por e-mail quando a exclusão for concluída.`,
        },
    ],
} as const

/** Link `mailto:` do pedido; com o e-mail da conta, o corpo já identifica quem pede. */
export function buildDeletionMailto(email?: string | null): string {
    const conta = email?.trim()
    const body = [
        "Olá, equipe Zaturno.",
        "",
        "Quero excluir a minha conta e os meus dados do Zaturno CRM.",
        "",
        `E-mail da conta: ${conta || "(informe o e-mail cadastrado)"}`,
        "Criei alguma empresa no Zaturno e quero excluí-la também? (sim/não, e qual)",
    ].join("\n")
    return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(DATA_DELETION_SUBJECT)}&body=${encodeURIComponent(body)}`
}
