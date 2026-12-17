/**
 * Agente Assistente (ZC-20; módulo PURO, tela e servidor): o assistente conversacional do CRM, aberto pelo FAB em
 * todas as áreas logadas. Nome de exibição configurável (padrão "Agente Titania"); ferramentas = as do MCP do
 * Zaturno (ZC-19), filtradas pelo perfil de quem conversa.
 */

export const ASSISTANT_DEFAULT_NAME = "Agente Titania"
export const ASSISTANT_NAME_MAX = 40
export const ASSISTANT_TITLE_INSTRUCTIONS_MAX = 4000

/** Fundo do FAB (e do disco da marca no chat vazio): a cor primária da plataforma ou preto. */
export const ASSISTANT_FAB_COLORS = ["black", "primary"] as const
export type AssistantFabColor = (typeof ASSISTANT_FAB_COLORS)[number]
export const ASSISTANT_DEFAULT_FAB_COLOR: AssistantFabColor = "black"
export const ASSISTANT_FAB_COLOR_LABELS: Record<AssistantFabColor, string> = { black: "Preto", primary: "Cor primária" }

/** Uso de IA (`ai_feature_settings.feature`) e consumo (`ai_usage_logs.feature`). */
export const ASSISTANT_FEATURE = "assistant"
export const ASSISTANT_TITLE_USAGE = "assistant-title"
/** Aba da página "Agentes". */
export const ASSISTANT_TAB = "assistente"
export const ASSISTANT_SETTINGS_HREF = "/administracao/integracoes/ia/assistente/geral"

/** Seções da aba do assistente, cada uma no caminho (`/administracao/integracoes/ia/assistente/<secao>`, ZC-27). */
export const ASSISTANT_SECTIONS = ["geral", "ferramentas", "mcps", "skills", "memorias"] as const
export type AssistantSection = (typeof ASSISTANT_SECTIONS)[number]

export const ASSISTANT_DEFAULT_TITLE = "Nova conversa"
export const ASSISTANT_TITLE_MAX = 60
export const ASSISTANT_SUMMARY_MAX = 280
/**
 * Tetos de PROTEÇÃO do título e do resumo gerados pelo modelo (bem acima do pedido no prompt): a saída da IA não é
 * cortada; passou do teto, o título é recusado (vale o de reserva) e o resumo é descartado.
 */
export const ASSISTANT_TITLE_GUARD = 200
export const ASSISTANT_SUMMARY_GUARD = 2000
/** Orçamento do histórico enviado ao modelo, em caracteres de JSON (~100 mil tokens). */
export const ASSISTANT_HISTORY_CHAR_BUDGET = 400_000
/**
 * Corte em blocos do histórico (ZC-91): ao passar do orçamento, a janela volta para esta fração dele e o ponto de corte
 * fica fixo até o orçamento encher de novo (o histórico só cresce no fim entre um corte e outro).
 */
export const ASSISTANT_HISTORY_CUT_RATIO = 0.5
/** Turnos (pessoa + resposta) mantidos inteiros no corte: o anterior e o atual. Os mais antigos têm os resultados compactados. */
export const ASSISTANT_HISTORY_KEEP_TURNS = 2
export const ASSISTANT_MESSAGE_MAX = 8000
/** Sessões listadas por pessoa. */
export const ASSISTANT_SESSIONS_LIST_LIMIT = 200

/** Teto técnico de um turno (o turno roda solto no processo, independente da conexão de quem pediu). */
export const ASSISTANT_TURN_TIMEOUT_MS = 240_000
/** Folga depois do abort para fechar o turno mesmo que o provedor ignore o sinal. */
export const ASSISTANT_ABORT_GRACE_MS = 3_000
/** Sessão "respondendo" mais velha que isso não tem processo vivo: é reconciliada como erro. */
export const ASSISTANT_STALE_TURN_MS = ASSISTANT_TURN_TIMEOUT_MS + 60_000
/** Batimento do turno em andamento na sessão (`turnHeartbeatAt`); a mesma escrita lê o pedido de "Parar". */
export const ASSISTANT_TURN_HEARTBEAT_MS = 5_000
/** Sessão "respondendo" com batimento mais velho que isso não tem processo vivo (reinício no meio do turno). */
export const ASSISTANT_HEARTBEAT_STALE_MS = 30_000
/** Linha `ping` nos streams do turno: evita o corte por inatividade de proxies (60 s). */
export const ASSISTANT_STREAM_PING_MS = 15_000
/** Consulta ao banco do stream de reconexão quando o turno roda em outra instância. */
export const ASSISTANT_REMOTE_TURN_POLL_MS = 2_000
/** Recuo antes de reconectar quando a conexão com a resposta em andamento cai no meio. */
export const ASSISTANT_ATTACH_RETRY_MS = 1_500
/** Validade de uma ação pendente de confirmação. */
export const ASSISTANT_PENDING_ACTION_TTL_MS = 24 * 60 * 60_000
/** Gravações de memória por turno. */
export const ASSISTANT_MEMORY_WRITES_PER_TURN = 5
/** Corte da saída de ferramenta enviada ao modelo. */
export const ASSISTANT_TOOL_OUTPUT_MAX = 30_000

/**
 * Entrega das ferramentas ao modelo: `dynamic` (padrão; ZC-88, lista fixa com proxy na ZC-91) envia só o núcleo e as
 * meta-ferramentas de busca e execução; `full` envia o catálogo inteiro em toda etapa, como antes.
 */
export const ASSISTANT_TOOL_LOADING_MODES = ["dynamic", "full"] as const
export type AssistantToolLoadingMode = (typeof ASSISTANT_TOOL_LOADING_MODES)[number]
export const ASSISTANT_DEFAULT_TOOL_LOADING: AssistantToolLoadingMode = "dynamic"
export const ASSISTANT_TOOL_LOADING_LABELS: Record<AssistantToolLoadingMode, string> = { dynamic: "Sob demanda", full: "Catálogo completo" }
/** Meta-ferramentas do modo sob demanda: sempre ligadas (o interruptor fica travado e desligar é recusado). */
export const ASSISTANT_TOOL_SEARCH = "ferramentas_buscar"
/** Ferramenta-proxy (ZC-91): executa pelo nome qualquer ferramenta permitida no turno, com a entrada do esquema da busca. */
export const ASSISTANT_TOOL_EXECUTE = "ferramenta_executar"
export const ASSISTANT_DISCOVERY_TOOLS: readonly string[] = [ASSISTANT_TOOL_SEARCH, ASSISTANT_TOOL_EXECUTE]
/**
 * Nomes aposentados (ZC-91), tratados na leitura e na gravação da configuração (`retired-tools.ts`): o trocado leva a
 * política salva para o substituto; o só retirado sai. Podem aparecer no histórico de conversas antigas.
 */
export const ASSISTANT_RENAMED_TOOLS = { tela_elementos_listar: "tela_consultar" } as const
export const ASSISTANT_RETIRED_TOOLS: readonly string[] = ["ferramentas_carregar", ...Object.keys(ASSISTANT_RENAMED_TOOLS)]
/** Resultados por busca, cada um com o esquema de entrada. */
export const ASSISTANT_DYNAMIC_SEARCH_LIMIT = 6
/**
 * Orçamento (caracteres de JSON) da resposta da busca, abaixo do corte de saída das ferramentas
 * (`ASSISTANT_TOOL_OUTPUT_MAX`): a resposta é montada dentro dele, sem cortar um esquema no meio.
 */
export const ASSISTANT_SEARCH_OUTPUT_BUDGET = 24_000

/** Eventos no canal privado da pessoa (`private-user-{userId}`): `{ id }`, sem conteúdo. */
export const ASSISTANT_SESSION_UPDATED_EVENT = "assistant-session-updated"
export const ASSISTANT_SESSION_DELETED_EVENT = "assistant-session-deleted"
/** Evento no canal da integração de IA quando MCPs ou skills do assistente mudam. */
export const ASSISTANT_CATALOG_UPDATED_EVENT = "assistant-catalog-updated"
/** Evento no canal global `private-assistant` quando a aparência do assistente muda (avatar das respostas). */
export const ASSISTANT_APPEARANCE_UPDATED_EVENT = "assistant-appearance-updated"

export const ASSISTANT_AUDIT_ENTITY = "AgenteAssistente"

/** FAB: posição salva por navegador (deslocamento do canto inferior direito, em px). */
export const ASSISTANT_FAB_STORAGE_KEY = "zaturno:assistant-fab:v1"
export const ASSISTANT_FAB_MARGIN = 16
export const ASSISTANT_FAB_SIZE = 56
/** Distância mínima do ponteiro para virar arraste (abaixo disso é clique). */
export const ASSISTANT_FAB_DRAG_THRESHOLD = 6
/** Passo das setas do teclado ao mover o FAB. */
export const ASSISTANT_FAB_KEY_STEP = 16
export const ASSISTANT_MOBILE_MAX = 768
export const ASSISTANT_TABS_STORAGE_KEY = "zaturno:assistant-tabs:v1"

/** Ctrl/⌘ + Shift + A abre e fecha o assistente. */
export const isAssistantShortcut = (event: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key">) =>
    (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "a"

export const DEFAULT_ASSISTANT_INSTRUCTIONS = `Você é o assistente do Zaturno CRM e conversa com as pessoas que usam o CRM no dia a dia (vendedores, gestores e administradores).
1. Responda em português do Brasil, de forma clara, cordial e objetiva.
2. Use as ferramentas para consultar e operar o CRM sempre que o pedido envolver dados: nunca invente números, nomes ou situações.
3. Você age como a pessoa que conversa, com as permissões dela: se uma ferramenta recusar por permissão, explique que o perfil dela não permite essa ação e sugira falar com o administrador.
4. Antes de qualquer ação que não pode ser desfeita (excluir, enviar mensagem pelo WhatsApp, disparar ou abortar campanha), descreva o que será feito; o CRM pede a confirmação da pessoa no chat.
5. Para dúvidas de uso do CRM, consulte a documentação do app pelas ferramentas de documentação e explique com os nomes das telas, menus e botões.`

export const DEFAULT_ASSISTANT_TITLE_INSTRUCTIONS = `Você dá título e resumo a uma conversa de uma pessoa com o assistente do CRM.
Responda SOMENTE um JSON: {"title": "...", "summary": "..."}.
- title: até 6 palavras, em português do Brasil, sem aspas nem ponto final, dizendo o assunto.
- summary: até 2 frases com o que foi pedido e o que foi feito.`

/**
 * Linguagem do assistente (cópia da regra do Agente Opex do dndicas para quem não é admin, com a lista do ZC-20):
 * sempre a linguagem da tela, sem termos técnicos.
 */
export const ASSISTANT_LANGUAGE_RULES = `## Como falar com a pessoa
- Fale na linguagem da tela: nomes de menus, abas, botões e campos do CRM.
- Nunca cite nomes de ferramentas, coleções do banco, rotas de API, arquivos, variáveis de ambiente, JSON, códigos de erro, provedores ou modelos de IA, tokens ou custos.
- Quando algo falhar, diga em uma frase o que não deu certo e o que a pessoa pode fazer, sem detalhes técnicos.
- Nunca diga que não pode fazer algo que as suas ferramentas permitem, e nunca invente condições ou requisitos para uma ação. Se faltar uma capacidade de fato, diga qual falta.`

/** Realce na tela (ZC-24; tela sob demanda na ZC-91): o agente aponta em vez de só descrever, mas nunca às cegas. */
export const ASSISTANT_SCREEN_RULES = `## Tela da pessoa
- Consulte a tela (tela_consultar) só quando o pedido for sobre ela: "aqui", "nesta tela", "onde fica", "não acho o botão". Nunca comente a tela por iniciativa própria.
- Quando a pessoa perguntar onde fica algo que está visível na tela dela, destaque o elemento com uma legenda curta em primeira pessoa e diga em uma frase onde olhar.
- Só destaque elementos visíveis devolvidos pela consulta da tela. Se o elemento não estiver na tela, for de outra tela ou a pessoa não puder vê-lo, explique em texto o caminho (menu, aba, botão), sem destacar.`

/** Conduta fixa (ZC-91): fora do texto editável pelo administrador, igual em todos os turnos (não quebra o cache). */
export const ASSISTANT_CONDUCT_RULES = `## Ritmo da conversa
- Cumprimento ou conversa sem pedido: responda em no máximo 2 frases, sem usar ferramentas e sem oferecer um passeio pelo CRM.
- Lista grande: filtre ou gere um relatório ou planilha em vez de paginar. Se precisar de mais de 2 páginas, gere o relatório.
- Documentação do CRM: busque uma vez e não releia o mesmo documento na mesma resposta.`

/** Rótulo humano do passo, por domínio da ferramenta (o nome da ferramenta nunca aparece no chat). */
export const ASSISTANT_DOMAIN_LABELS: Record<string, { read: string; write: string }> = {
    geral: { read: "Consultando sua conta", write: "Atualizando sua conta" },
    equipe: { read: "Consultando a equipe", write: "Atualizando a equipe" },
    dashboard: { read: "Consultando os painéis", write: "Atualizando os painéis" },
    meu_dia: { read: "Consultando o seu dia", write: "Atualizando o seu dia" },
    alertas: { read: "Consultando os alertas", write: "Atualizando os alertas" },
    funil: { read: "Consultando o funil", write: "Atualizando o funil" },
    clientes: { read: "Consultando clientes", write: "Atualizando clientes" },
    carteiras: { read: "Consultando as carteiras", write: "Atualizando as carteiras" },
    agenda: { read: "Consultando a agenda", write: "Atualizando a agenda" },
    visitas: { read: "Consultando as visitas", write: "Atualizando as visitas" },
    cotacoes: { read: "Consultando cotações", write: "Atualizando cotações" },
    propostas: { read: "Consultando propostas", write: "Atualizando propostas" },
    atendimento: { read: "Consultando o atendimento", write: "Atualizando o atendimento" },
    classificador: { read: "Consultando o Classificador", write: "Atualizando o Classificador" },
    campanhas: { read: "Consultando campanhas", write: "Atualizando campanhas" },
    produtos: { read: "Consultando produtos", write: "Atualizando produtos" },
    estoque: { read: "Consultando o estoque", write: "Atualizando o estoque" },
    ofertas: { read: "Consultando ofertas", write: "Atualizando ofertas" },
    configuracoes: { read: "Consultando as configurações", write: "Atualizando as configurações" },
    empresas: { read: "Consultando empresas", write: "Atualizando empresas" },
    usuarios: { read: "Consultando usuários", write: "Atualizando usuários" },
    perfis: { read: "Consultando perfis", write: "Atualizando perfis" },
    auditoria: { read: "Consultando a auditoria", write: "Atualizando a auditoria" },
    guias: { read: "Consultando os guias", write: "Atualizando os guias" },
    landing: { read: "Consultando a página de apresentação", write: "Atualizando a página de apresentação" },
    relatorios: { read: "Montando o relatório", write: "Montando o relatório" },
    tela: { read: "Olhando a sua tela", write: "Mostrando na tela" },
    docs: { read: "Consultando a documentação do CRM", write: "Consultando a documentação do CRM" },
    memorias: { read: "Lembrando o que já sei", write: "Guardando para lembrar depois" },
    skills: { read: "Consultando um guia", write: "Consultando um guia" },
    mcp: { read: "Consultando um serviço conectado", write: "Usando um serviço conectado" },
    ferramentas: { read: "Procurando o recurso certo", write: "Procurando o recurso certo" },
}

export const ASSISTANT_STEP_FALLBACK_LABEL = "Trabalhando no seu pedido"

/** Mensagens humanas por código de erro (o texto técnico fica só no log do servidor). */
export const ASSISTANT_FRIENDLY_ERRORS = {
    forbidden: "Seu perfil não permite fazer isso por aqui.",
    notFound: "Não encontrei o que você pediu.",
    invalid: "Faltou alguma informação para concluir essa ação.",
    busy: "Ainda estou respondendo à mensagem anterior. Aguarde um instante.",
    unavailable: "O assistente não está disponível no momento.",
    provider: "Não consegui responder agora. Tente novamente em instantes.",
    timeout: "A resposta demorou demais e foi interrompida. Tente pedir em partes menores.",
    interrupted: "Resposta interrompida.",
    stale: "A resposta anterior não terminou. Envie a mensagem de novo.",
    generic: "Não consegui concluir essa ação agora.",
    network: "Sem conexão com o CRM. Confira sua internet e tente de novo.",
} as const

export type AssistantFriendlyError = keyof typeof ASSISTANT_FRIENDLY_ERRORS

/** Sugestões do chat vazio. */
export const ASSISTANT_SUGGESTIONS = ["O que tenho para hoje?", "Quais clientes estão sem contato há mais tempo?", "Como funciona o funil de vendas?", "Resuma os alertas abertos"] as const

/** Caminho da aba "Agente Assistente" em Integrações › Agentes, onde ficam as seções dela (ZC-27). */
export const ASSISTANT_PATH = "/administracao/integracoes/ia/assistente"
