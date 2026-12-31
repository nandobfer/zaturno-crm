/** Sites e formulários do Marketing (ZC-94): vocabulário e limites. Módulo PURO: tela e servidor. */

/** Campos do CRM que um formulário pode preencher. O e-mail só ajuda a identificar um recebimento pendente. */
export const FORM_FIELDS = ["nome", "celular", "telefone", "email", "cargo"] as const
export type FormField = (typeof FORM_FIELDS)[number]
export const FORM_FIELD_LABELS: Record<FormField, string> = { nome: "Nome", celular: "Celular", telefone: "Telefone fixo", email: "E-mail", cargo: "Cargo" }

/** Como o envio aceito pelo site é confirmado. `submit` cru nunca basta. */
export const CONFIRMATION_MODES = ["evento", "pagina_sucesso", "gtm", "api"] as const
export type ConfirmationMode = (typeof CONFIRMATION_MODES)[number]
export const CONFIRMATION_LABELS: Record<ConfirmationMode, string> = {
    evento: "Evento de sucesso no site (JavaScript)",
    pagina_sucesso: "Página de confirmação",
    gtm: "Evento do Google Tag Manager",
    api: "API do servidor do site",
}
export const CONFIRMATION_HINTS: Record<ConfirmationMode, string> = {
    evento: "O site avisa o script quando o formulário foi aceito.",
    pagina_sucesso: "O envio é confirmado quando o visitante chega à página de agradecimento. Acrescente ?zt_envio= com o valor do campo oculto zaturno_submissao para indicar o envio aceito.",
    gtm: "Um evento do dataLayer confirma que o formulário foi aceito.",
    api: "O servidor do site envia os dados com a credencial privada. O script só preenche os campos ocultos.",
}

export const SITE_STATUSES = ["aguardando_instalacao", "script_detectado", "aguardando_formulario", "recebendo", "whatsapp", "atencao", "pausado"] as const
export type SiteStatus = (typeof SITE_STATUSES)[number]
export const SITE_STATUS_LABELS: Record<SiteStatus, string> = {
    aguardando_instalacao: "Aguardando instalação",
    script_detectado: "Script detectado",
    aguardando_formulario: "Aguardando formulário",
    recebendo: "Recebendo formulários",
    whatsapp: "WhatsApp configurado",
    atencao: "Requer atenção",
    pausado: "Pausado",
}
export const SITE_STATUS_HINTS: Record<SiteStatus, string> = {
    aguardando_instalacao: "O CRM ainda não recebeu comunicação válida deste site.",
    script_detectado: "O script foi encontrado em uma origem autorizada. Cadastre e ative um formulário ou um botão de WhatsApp.",
    aguardando_formulario: "O script funciona, mas ainda não houve envio confirmado.",
    recebendo: "Um envio válido já foi recebido.",
    whatsapp: "O script funciona e o site usa só botões de WhatsApp.",
    atencao: "Há uma falha de configuração ou recebimentos com pendência.",
    pausado: "O recebimento está interrompido.",
}

/** Problemas que o script pode relatar, sem dado do visitante. */
export const SCRIPT_PROBLEMS = ["formulario_nao_encontrado", "campo_nao_encontrado", "armazenamento_indisponivel", "instalacao_duplicada", "confirmacao_sem_dados", "confirmacao_ambigua", "whatsapp_outro_numero"] as const
export const SITE_PROBLEMS = [...SCRIPT_PROBLEMS, "origem_nao_autorizada", "formulario_desconhecido", "credencial_invalida"] as const
export type SiteProblem = (typeof SITE_PROBLEMS)[number]
export const SITE_PROBLEM_LABELS: Record<SiteProblem, { titulo: string; orientacao: string }> = {
    formulario_nao_encontrado: { titulo: "Formulário não encontrado na página", orientacao: "Confira o seletor do formulário no cadastro." },
    campo_nao_encontrado: { titulo: "Campo mapeado não encontrado", orientacao: "Confira o nome dos campos no mapeamento do formulário." },
    armazenamento_indisponivel: { titulo: "Armazenamento do navegador bloqueado", orientacao: "A origem não acompanha a navegação nesses visitantes. Os envios continuam chegando." },
    instalacao_duplicada: { titulo: "Script instalado mais de uma vez", orientacao: "Mantenha só uma instalação: direta ou pelo Google Tag Manager." },
    confirmacao_sem_dados: { titulo: "Confirmação sem os dados do formulário", orientacao: "O sucesso foi avisado sem um envio antes. Confira o evento ou a página de confirmação." },
    confirmacao_ambigua: { titulo: "Confirmação sem o identificador do envio", orientacao: "Havia mais de um envio em aberto e nenhum foi registrado. Informe o submissaoId na confirmação, ou zt_envio no endereço da página de sucesso." },
    whatsapp_outro_numero: { titulo: "Botão de WhatsApp com outro número", orientacao: "O link do site aponta para um número diferente do cadastrado no botão e não foi alterado. Corrija o link ou o número do botão." },
    origem_nao_autorizada: { titulo: "Chamada de um domínio não autorizado", orientacao: "Inclua o endereço completo do site nos domínios autorizados, com https e, se houver, www." },
    formulario_desconhecido: { titulo: "Formulário desconhecido ou pausado", orientacao: "Confira o identificador usado no site e se o formulário está ativo." },
    credencial_invalida: { titulo: "Credencial privada recusada", orientacao: "Atualize a credencial no servidor do site ou gere uma nova." },
}

export const SUBMISSION_STATES = ["processando", "pendente", "bloqueada", "concluida", "descartada"] as const
export type SubmissionState = (typeof SUBMISSION_STATES)[number]
export const SUBMISSION_STEPS = ["recebida", "validada", "contato", "oportunidade", "origem", "concluida"] as const
export type SubmissionStep = (typeof SUBMISSION_STEPS)[number]
export const SUBMISSION_CHANNELS = ["navegador", "api"] as const
export type SubmissionChannel = (typeof SUBMISSION_CHANNELS)[number]
/** `ausente` ainda aceita a origem vinda pelo outro canal; `descartada` nunca volta. */
export const ATTRIBUTION_STATES = ["ausente", "pendente", "feita", "descartada"] as const
export type AttributionState = (typeof ATTRIBUTION_STATES)[number]

export const PENDING_REASONS = ["sem_celular", "telefone_fixo", "numero_em_varios_cadastros", "contato_arquivado", "filial_invalida", "etapa_invalida", "falha_processamento"] as const
export type PendingReason = (typeof PENDING_REASONS)[number]
export const PENDING_LABELS: Record<PendingReason, { titulo: string; acao: string }> = {
    sem_celular: { titulo: "Sem celular válido", acao: "Informe o celular correto da pessoa." },
    telefone_fixo: { titulo: "Só telefone fixo", acao: "Informe um celular da pessoa." },
    numero_em_varios_cadastros: { titulo: "Número em mais de um cadastro", acao: "Escolha a qual contato o envio pertence." },
    contato_arquivado: { titulo: "Contato arquivado", acao: "Escolha o contato certo ou informe outro celular." },
    filial_invalida: { titulo: "Filial de destino indisponível", acao: "Corrija a filial do formulário e reprocesse." },
    etapa_invalida: { titulo: "Coluna do funil indisponível", acao: "Corrija a coluna inicial do formulário e reprocesse." },
    falha_processamento: { titulo: "Falha ao processar", acao: "Tente reprocessar." },
}

export const SITE_LIMITS = {
    nome: 80,
    origens: 20,
    seletor: 200,
    campoExterno: 120,
    valor: 300,
    utm: 200,
    clique: 500,
    visitas: 20,
    mensagemWhatsapp: 500,
    /** Corpo das rotas públicas. */
    corpoBytes: 64 * 1024,
} as const

/** Prazos dos recebimentos (D2). Um lugar só, para revisão posterior. */
export const SUBMISSION_RETENTION = { pendenteDias: 30, identidadeDias: 90 } as const
/** Teto do armazenamento da origem no navegador. */
export const BROWSER_STORAGE_DAYS = 90
/** Validade do comprovante temporário do navegador. */
export const BROWSER_SESSION_MS = 2 * 60 * 60_000

export const SUBMISSION_PROCESSING = { lote: 100, reservaMs: 2 * 60_000, esperaInicialMs: 60_000, esperaMaximaMs: 60 * 60_000, maxTentativas: 20 } as const

/** Chamadas por minuto. */
export const RATE_LIMITS = { trafegoPorMinuto: 60, sitePorMinuto: 1200, capturaTrafegoPorMinuto: 10, capturaSitePorMinuto: 300, credencialPorMinuto: 300 } as const

export const SCRIPT_PATH = "/marketing/v1.js"
export const CREDENTIAL_PREFIX = "zms_"
export const CREDENTIAL_OPERATIONS = ["emitir", "trocar", "revogar"] as const
export type CredentialOperation = (typeof CREDENTIAL_OPERATIONS)[number]
/** Validade da confirmação de uma operação na credencial. */
export const CREDENTIAL_CONFIRMATION_MS = 5 * 60_000
/** Validade do código que leva a origem a outro endereço do site. */
export const TRANSFER_MS = 5 * 60_000
/** Prazo para acrescentar a origem a um envio já aceito; o mesmo do script. */
export const COMPLETION_MS = 30 * 60_000
export const FORM_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,59}$/

/** Referência do WhatsApp (ZC-97). Prazos e limites num lugar só, fora das regras dos planos. */
export const REFERENCE_STATES = ["pendente", "usada", "revogada", "expirada"] as const
export type ReferenceState = (typeof REFERENCE_STATES)[number]
export const REFERENCE = {
    /** Marca do CRM: sem ela, "Ref:" é uma referência comercial da pessoa e fica no texto. O `v1.js` usa a mesma. */
    prefixo: "Ref: ZT-",
    tamanho: 10,
    /** Base32 sem I, L, O e U. */
    alfabeto: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
    validadeMs: 24 * 60 * 60_000,
    /** Depois de vencida, a mensagem que chegou a tempo ainda pode terminar a associação. */
    retomadaMs: 24 * 60 * 60_000,
} as const
export const REFERENCE_LIMITS = { trafegoPorMinuto: 20, sitePorMinuto: 300, empresaPorDia: 50_000, geralPorDia: 500_000, candidatosPorMinuto: 10 } as const
/** Prévia e teste local: nunca foi emitida. */
export const SAMPLE_REFERENCE = "A7K2M9PX4Q"

export const BUTTON_STATUSES = ["pausado", "destino_indisponivel", "leads_desligados", "aguardando_instalacao", "nao_encontrado", "pronto", "aguardando_conversa", "recebendo"] as const
export type ButtonStatus = (typeof BUTTON_STATUSES)[number]
export const BUTTON_STATUS_LABELS: Record<ButtonStatus, string> = {
    pausado: "Pausado",
    destino_indisponivel: "Destino indisponível",
    leads_desligados: "Criação de leads desligada",
    aguardando_instalacao: "Aguardando instalação",
    nao_encontrado: "Botão não encontrado",
    pronto: "Pronto para identificar",
    aguardando_conversa: "Aguardando confirmação",
    recebendo: "Recebendo conversas",
}
export const BUTTON_STATUS_HINTS: Record<ButtonStatus, string> = {
    pausado: "Nenhuma referência é emitida. O link do site continua funcionando.",
    destino_indisponivel: "Confira o número e a conexão em Configurações › WhatsApp.",
    leads_desligados: "Esta instância não cria leads. Ligue a criação de leads na configuração dela para identificar a origem.",
    aguardando_instalacao: "Instale o script no site.",
    nao_encontrado: "O script funciona, mas ainda não encontrou este botão. Confira o seletor ou o atributo do elemento.",
    pronto: "Configuração válida. A referência entra na mensagem de quem autorizou e chegou por uma campanha.",
    aguardando_conversa: "Há referências emitidas e nenhuma conversa confirmada ainda. É normal: nem todo visitante envia a mensagem.",
    recebendo: "Conversas já foram ligadas a visitas do site.",
}
