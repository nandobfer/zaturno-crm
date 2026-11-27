/**
 * Catálogo das integrações administráveis (cópia do Smart Desk, catálogo do CRM).
 *
 * Integrações ativas: Autenticação (login com Google, duração da sessão e perfil padrão do
 * cadastro), Pusher, SMTP, Storage S3, API do CRM, Crons,
 * Consulta de CEP, Inteligência artificial (`ai`, com os provedores `ai_*` como integrações-filhas,
 * que só aparecem dentro dela — cópia do módulo de IA do my-tasks), Atendimento, Meta (canal
 * WhatsApp: webhook, mídia recebida e App do Zaturno; os números ficam no cadastro de cada empresa),
 * Engramind (memórias do Agente Vendedor, ZC-2), Tema (cor e marca da plataforma, configuradas num
 * card próprio, ZC-3), Planos (planos da página inicial), Termos e privacidade (termos versionados com aceite
 * obrigatório), as duas com card próprio (ZC-9), e Landing Page (textos e seções da página de apresentação,
 * versionados, com card próprio, ZC-14). Não há
 * integração "Em desenvolvimento" no momento (`IN_DEVELOPMENT_INTEGRATIONS` vazio).
 *
 * Fonte única dos metadados: nome, descrição, ambiente padrão, permissões e campos. É
 * módulo PURO (sem dependência de servidor) — a tela usa o mesmo catálogo para desenhar o
 * formulário e o servidor o usa para validar, resolver defaults e decidir o que criptografar.
 *
 * Precedência de valores (ver `config.ts`): banco → variável de ambiente legada → default do
 * código. As chaves `env` existem para a migração inicial e como fallback enquanto o banco
 * não tiver o documento.
 */

import type { PermissionKey } from "@/lib/permissions/catalog"
import { PUBLIC_API_SPEC_PATH } from "@/lib/public-api/paths"
import type { Schedule } from "./schedule"
import { GARIMPEIRO_JOB_ID } from "@/features/garimpeiro/constants"
import { DEEPSEEK_DEFAULT_HOLIDAYS_TEXT } from "@/lib/ai/pricing/deepseek"

export { GARIMPEIRO_JOB_ID }

/** Tamanho do painel dos guias de primeiros passos (ZC-24), configurável na integração Guias. */
export const GUIDE_WINDOW = {
    largura: { padrao: 440, min: 320, max: 720 },
    altura: { padrao: 560, min: 320, max: 900 },
} as const

export const INTEGRATION_IDS = [
    "auth",
    "pusher",
    "smtp",
    "storage_s3",
    "crm_api",
    "crons",
    "cep",
    "ai",
    "ai_gemini",
    "ai_openai",
    "ai_anthropic",
    "ai_opencode_go",
    "ai_deepseek",
    "ai_command_code",
    "ai_vercel_gateway",
    "ai_jev",
    "atendimento",
    "engramind",
    "tema",
    "meta",
    "evolution",
    "planos",
    "termos",
    "landing",
    "guides",
    "pagamentos",
    "exa",
    "fx_ptax",
    "models_dev",
] as const

export type IntegrationId = (typeof INTEGRATION_IDS)[number]

/** Integrações exibidas na lista como "Em desenvolvimento" (sem configuração nem ações). */
export const IN_DEVELOPMENT_INTEGRATIONS: readonly { id: string; name: string; description: string; viewKey: PermissionKey }[] = []

export type InDevelopmentIntegrationId = string

export function getInDevelopmentIntegration(id: string) {
    return IN_DEVELOPMENT_INTEGRATIONS.find((item) => item.id === id)
}

export type IntegrationEnvironment = "interno" | "externo"

export const INTEGRATION_ENVIRONMENT_LABELS: Record<IntegrationEnvironment, string> = {
    interno: "Interno",
    externo: "Externo",
}

/**
 * `token`: texto visível com ações Copiar e Gerar novo token (ex.: token entregue a clientes).
 * `textarea`: texto longo (até 2000 caracteres). `select`: um dos `options` em lista suspensa.
 * `segmented`: um dos `options` em botões lado a lado (poucas opções, ex.: Cluster | Host).
 */
export type PublicFieldKind = "text" | "url" | "number" | "boolean" | "token" | "textarea" | "select" | "segmented" | "cron-jobs"

export interface FieldOption {
    readonly value: string
    readonly label: string
}

/** Campo exibido (e exigido) só quando outro campo público tem o valor indicado. */
export interface FieldCondition {
    readonly field: string
    readonly equals: string
}

export type PublicFieldValue = string | number | boolean | CronJobConfig[]

export interface PublicFieldDef {
    readonly key: string
    readonly label: string
    readonly description?: string
    readonly kind: PublicFieldKind
    /** Variáveis legadas, em ordem de preferência. */
    readonly env?: readonly string[]
    readonly defaultValue?: PublicFieldValue
    readonly placeholder?: string
    readonly unit?: string
    readonly min?: number
    readonly max?: number
    readonly required?: boolean
    /** Somente `select` e `segmented`. */
    readonly options?: readonly FieldOption[]
    /**
     * Sem condição, o campo sempre aparece. Com condição, some da tela quando ela não vale e o
     * valor salvo é preservado (volta a valer quando a condição volta a ser verdadeira).
     */
    readonly visibleWhen?: FieldCondition
    /** Somente `url`: aceita só a origem (`esquema://host:porta`), sem caminho. */
    readonly urlOriginOnly?: boolean
}

export interface SecretFieldDef {
    readonly key: string
    readonly label: string
    readonly description?: string
    readonly env?: readonly string[]
    readonly required?: boolean
    /**
     * Chaveiro (provedores de IA por API key): várias chaves nomeadas, várias em uso (rodízio). Gravado SOMENTE
     * pelas rotas do chaveiro (`/api/ai/providers/{provider}/keys`): fica fora do PATCH genérico.
     */
    readonly keyRing?: boolean
    /**
     * Gravado SOMENTE pela configuração automática da própria integração (ex.: token do agente e
     * segredo do webhook do Engramind): fica fora do PATCH genérico e da tela de segredos.
     */
    readonly managed?: boolean
    /**
     * Obrigatório só quando um campo público tem o valor indicado (ex.: a chave de produção dos Pagamentos
     * só é exigida no modo Produção). O PATCH genérico recusa deixar o segredo vazio nesse caso.
     */
    readonly requiredWhen?: FieldCondition
}

export interface IntegrationDef {
    readonly id: IntegrationId
    /** Integração-filha: só aparece dentro da integração-mãe (ex.: provedores de IA em `ai`). */
    readonly parent?: IntegrationId
    readonly name: string
    /** Uma linha, curta — a tabela trunca o excedente. */
    readonly description: string
    readonly defaultEnvironment: IntegrationEnvironment
    readonly viewKey: PermissionKey
    readonly editKey: PermissionKey
    /**
     * Abre a documentação Swagger (OpenAPI) e executa operações pelo explorador. Sem chave (ex.: Tema, que
     * não tem API para explorar), ninguém explora.
     */
    readonly exploreKey?: PermissionKey
    /**
     * Adaptador do explorador: campo público com a URL base das chamadas e autenticação injetada
     * pelo servidor. Sem adaptador, as chamadas seguem o `servers` da especificação e vão sem
     * credenciais. Ver `src/features/integrations/openapi/adapters.ts`.
     */
    readonly explorer?: ExplorerAdapterDef
    /**
     * Documentação servida pela própria aplicação: caminho relativo à URL interna. Quando
     * presente, a `swaggerUrl` é derivada automaticamente e não pode ser editada.
     */
    readonly managedSwaggerPath?: string
    /** Variáveis legadas que ligavam o debug antes desta tela. */
    readonly debugEnv?: readonly string[]
    /** Pusher não retransmite os próprios logs de debug (recursão). */
    readonly streamsDebugOverPusher: boolean
    readonly publicFields: readonly PublicFieldDef[]
    readonly secretFields: readonly SecretFieldDef[]
}

/** Declaração pura do adaptador; os headers são montados no servidor (`openapi/adapters.ts`). */
export interface ExplorerAdapterDef {
    /** Campo público com a URL base; `"internal"` usa a URL interna da própria aplicação. */
    readonly baseUrlField: string
    /** Usa só a origem do campo (a URL configurada pode apontar para um caminho). */
    readonly originOnly?: boolean
    /** Resumo exibido no explorador (nunca o valor da credencial). */
    readonly authLabel: string
}

/** `baseUrlField` especial: URL interna da aplicação (`getInternalBaseUrl`). */
export const EXPLORER_INTERNAL_BASE_URL = "internal"

// ---------------------------------------------------------------------------
// Crons
// ---------------------------------------------------------------------------

export type CronJobKind = "http" | "internal"

export interface CronJobConfig {
    id: string
    label: string
    kind: CronJobKind
    /** Somente `http`: rota da própria aplicação chamada com `Bearer CRON_SECRET`. */
    path?: string
    schedule: Schedule
    enabled: boolean
}

export const HEALTH_CHECK_JOB_ID = "integrations-health-check"
export const PRICE_VIGENCIA_JOB_ID = "precos-virada-vigencia"
export const CLASSIFICADOR_JOB_ID = "classificador-classificar"
export const PORTFOLIO_COVERAGE_JOB_ID = "carteira-coberturas"
export const PORTFOLIO_RETURN_JOB_ID = "carteira-devolucao-bolsao"
export const PORTFOLIO_IMPORTANCE_JOB_ID = "carteira-importancia"
export const CONVERSATION_RESERVATION_JOB_ID = "conversa-reserva-vencida"
export const MORNING_SUMMARY_JOB_ID = "resumo-matinal"
export const VISITS_JOB_ID = "visitas"
export const ALERTS_JOB_ID = "central-de-alertas"
/** Leitura dos documentos da base de conhecimento do Agente Vendedor (issue #285). */
export const SALES_AGENT_KNOWLEDGE_JOB_ID = "agente-vendedor-leitura-documentos"
/** Limpeza diária dos órfãos da base de conhecimento do Agente Vendedor (issue #285). */
export const SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID = "agente-vendedor-limpeza-base"
/** Entrega das gravações de memória que o Engramind não aceitou (fila `engramind_pending_writes`, ZC-2). */
export const ENGRAMIND_PENDING_WRITES_JOB_ID = "engramind-entregar-pendencias"
/** Cancelamentos agendados das assinaturas (24 h antes da cobrança) e fim do acesso pago (ZC-23). */
export const PAYMENTS_JOB_ID = "pagamentos"
/** Continua a "Sincronizar histórico" das instâncias de WhatsApp Web (ZC-47) que pararam no meio de uma fatia. */
export const WHATSAPP_WEB_HISTORY_JOB_ID = "whatsapp-web-historico"
/** ZC-63: grava a PTAX (venda) de cada dia, usada nos valores em R$ dos custos de IA. */
export const FX_PTAX_JOB_ID = "fx-ptax-daily"
/** ZC-63: grava o uso total diário das assinaturas de IA (OpenCode Go, Command Code), base do rateio da mensalidade. */
export const AI_SUBSCRIPTION_DAYS_JOB_ID = "ai-subscription-days"

// Custos de IA (ZC-63): fontes públicas, sem credencial.
export const FX_PTAX_DEFAULT_URL = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata"
export const MODELS_DEV_DEFAULT_CATALOG_URL = "https://models.dev/api.json"

/**
 * Rotinas padrão. Disparo e agendamento de campanhas NUNCA são rotinas deste agendador
 * (constituição): o disparo pelo WhatsApp será reconstruído no produto.
 */
export const DEFAULT_CRON_JOBS: CronJobConfig[] = [
    {
        id: HEALTH_CHECK_JOB_ID,
        label: "Verificação de status das integrações",
        kind: "internal",
        schedule: { type: "interval", minutes: 5 },
        enabled: true,
    },
    {
        // Só avisa as telas abertas (o preço já é calculado na leitura); desligada, nada fica errado.
        id: PRICE_VIGENCIA_JOB_ID,
        label: "Avisar as telas da virada de preço dos produtos",
        kind: "internal",
        schedule: { type: "daily", time: "00:00" },
        enabled: true,
    },
    {
        // Agente Classificador (issue #45): classifica a base de clientes uma vez por dia.
        id: CLASSIFICADOR_JOB_ID,
        label: "Classificar a base de clientes (Agente Classificador)",
        kind: "internal",
        schedule: { type: "daily", time: "07:00" },
        enabled: true,
    },
    {
        // Cobertura temporária da carteira (issue #88): aplica as que começam e devolve as que terminaram.
        id: PORTFOLIO_COVERAGE_JOB_ID,
        label: "Aplicar as coberturas temporárias de carteira",
        kind: "internal",
        schedule: { type: "daily", time: "00:05" },
        enabled: true,
    },
    {
        // Devolução ao Bolsão (issue #88): avisos e devolução dos clientes sem contato (regra por empresa).
        id: PORTFOLIO_RETURN_JOB_ID,
        label: "Devolver ao Bolsão os clientes sem contato",
        kind: "internal",
        schedule: { type: "daily", time: "03:00" },
        enabled: true,
    },
    {
        // Importância do cliente (issue #87): faturamento de 12 meses e curva de Pareto, depois do Classificador.
        id: PORTFOLIO_IMPORTANCE_JOB_ID,
        label: "Calcular a Importância dos clientes (faturamento de 12 meses)",
        kind: "internal",
        schedule: { type: "daily", time: "06:30" },
        enabled: true,
    },
    {
        // Meu dia (issue #90): o horário e os dias são de cada empresa (Configurações › Carteira); a rotina só
        // confere a cada 5 minutos quem está na hora e envia uma vez por vendedor e dia.
        id: MORNING_SUMMARY_JOB_ID,
        label: "Enviar o resumo matinal aos vendedores (WhatsApp)",
        kind: "internal",
        schedule: { type: "interval", minutes: 5 },
        enabled: true,
    },
    {
        // Visitas e check-in (issue #51): lembrete da visita aberta há 4 horas e fechamento à meia-noite
        // ("Sem check-out" e "Não realizada").
        id: VISITS_JOB_ID,
        label: "Lembrar e fechar visitas abertas (Visitas e check-in)",
        kind: "internal",
        schedule: { type: "interval", minutes: 5 },
        enabled: true,
    },
    {
        // Reserva da conversa da campanha (issue #245): conversas com o prazo da vendedora vencido vão ao Bolsão.
        // Não dispara nem agenda campanha: só libera conversas já recebidas.
        id: CONVERSATION_RESERVATION_JOB_ID,
        label: "Mandar ao Bolsão as conversas com a reserva da vendedora vencida",
        kind: "internal",
        schedule: { type: "interval", minutes: 5 },
        enabled: true,
    },
    {
        // Central de alertas (#166): abre, reatribui, fecha sozinho e reabre os alertas de cada empresa.
        // Só avisa no CRM (sino e tela Alertas); não envia WhatsApp nem e-mail. Nasce desligada: liga quem
        // configurou Configurações › Alertas das empresas (senão a 1ª rodada abre alertas com o prazo padrão).
        id: ALERTS_JOB_ID,
        label: "Avaliar os alertas das empresas (Central de alertas)",
        kind: "internal",
        schedule: { type: "interval", minutes: 15 },
        enabled: false,
    },
    {
        // A leitura começa logo depois do envio; esta rotina continua os documentos grandes (lotes de páginas)
        // e retoma leituras interrompidas. Sem documento pendente, não faz nada.
        id: SALES_AGENT_KNOWLEDGE_JOB_ID,
        label: "Continuar a leitura dos documentos da base de conhecimento do Agente Atendente",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Trechos de versão antiga ou de documento excluído, sugestões pendentes de documento excluído e
        // arquivos do storage sem documento (envio nunca confirmado, troca ou exclusão que falhou). Madrugada,
        // fora da carga noturna do BI (21h10 à 1h30).
        id: SALES_AGENT_KNOWLEDGE_CLEANUP_JOB_ID,
        label: "Limpar trechos, sugestões e arquivos órfãos da base de conhecimento do Agente Atendente",
        kind: "internal",
        schedule: { type: "daily", time: "04:00" },
        enabled: true,
    },
    {
        // Memórias do Agente Vendedor que o Engramind recusou por estar fora do ar (ZC-2).
        id: ENGRAMIND_PENDING_WRITES_JOB_ID,
        label: "Entregar ao Engramind as memórias pendentes do Agente Atendente",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Pagamentos (ZC-23): cancela no gateway, 24 h antes da cobrança, o que foi agendado para o fim do período e
        // encerra o acesso vencido. Nasce LIGADA: sem ela a cobrança cancelada continuaria acontecendo.
        id: PAYMENTS_JOB_ID,
        label: "Cancelar as assinaturas agendadas e encerrar acessos vencidos (Pagamentos)",
        kind: "internal",
        schedule: { type: "interval", minutes: 15 },
        enabled: true,
    },
    {
        // WhatsApp Web (ZC-47): a sincronização do histórico começa na hora e segue por fatias; esta rotina retoma as
        // que pararam (fim da função na Vercel, reinício do servidor). Sem sincronização pendente, não faz nada.
        id: WHATSAPP_WEB_HISTORY_JOB_ID,
        label: "Continuar a sincronização do histórico do WhatsApp Web",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Agente Garimpeiro (ZC-50): enfileira um turno por empresa ligada. Espelhada na aba global (Integrações ›
        // Inteligência artificial › Agente Garimpeiro), que edita ESTA rotina. Com o global desligado, responde o motivo.
        id: GARIMPEIRO_JOB_ID,
        label: "Prospectar empresas (Agente Garimpeiro)",
        kind: "internal",
        schedule: { type: "interval", minutes: 30 },
        enabled: true,
    },
    {
        // Custos de IA (ZC-63): cotação do dólar para os valores em R$; preenche os dias que faltam.
        id: FX_PTAX_JOB_ID,
        label: "Gravar a cotação do dólar (PTAX do Banco Central)",
        kind: "internal",
        schedule: { type: "interval", minutes: 180 },
        enabled: true,
    },
    {
        // Custos de IA (ZC-63): uso total diário das assinaturas (OpenCode Go e Command Code), base do rateio da
        // mensalidade. As APIs de cota guardam pouco histórico, então cada dia é gravado enquanto ainda é legível.
        id: AI_SUBSCRIPTION_DAYS_JOB_ID,
        label: "Gravar o uso diário das assinaturas de IA (rateio do custo efetivo)",
        kind: "internal",
        schedule: { type: "interval", minutes: 30 },
        enabled: true,
    },
]

// ---------------------------------------------------------------------------
// Pusher
// ---------------------------------------------------------------------------

/** `cluster`: Pusher na nuvem. `host`: servidor próprio compatível (ex.: Soketi) por URL. */
export type PusherMode = "cluster" | "host"

// ---------------------------------------------------------------------------
// Atendimento
// ---------------------------------------------------------------------------

/** `outros`: só nas mensagens de quem não era o responsável. `todos`: em toda mensagem de pessoa. */
export type ServicePerfilNoBalao = "outros" | "todos"

export const SERVICE_PERFIL_NO_BALAO_OPTIONS = [
    { value: "outros", label: "Só de quem não é o responsável" },
    { value: "todos", label: "Em todas as mensagens de pessoas" },
] as const satisfies readonly FieldOption[]

export const PUSHER_MODE_OPTIONS = [
    { value: "cluster", label: "Cluster Pusher" },
    { value: "host", label: "Host próprio" },
] as const satisfies readonly FieldOption[]

// ---------------------------------------------------------------------------
// Campos condicionais
// ---------------------------------------------------------------------------

/** Valor de um campo para a condição: vazio cai no default do campo controlador. */
function conditionValue(fields: readonly PublicFieldDef[], values: Record<string, unknown>, key: string): string {
    const raw = values[key]
    if (raw !== undefined && raw !== null && raw !== "") return String(raw)
    const controller = fields.find((field) => field.key === key)
    return controller?.defaultValue === undefined ? "" : String(controller.defaultValue)
}

/** O campo aparece (e vale) com os valores informados? */
export function isPublicFieldVisible(
    field: PublicFieldDef,
    fields: readonly PublicFieldDef[],
    values: Record<string, unknown>,
): boolean {
    if (!field.visibleWhen) return true
    return conditionValue(fields, values, field.visibleWhen.field) === field.visibleWhen.equals
}

/**
 * Campo condicional obrigatório que ficaria vazio com os valores informados. Só olha campos com
 * `visibleWhen` e só quando a mudança (`touched`) toca o campo ou o seu controlador — assim trocar
 * o modo sem preencher o campo exigido é recusado, sem travar edições alheias em configurações
 * antigas.
 */
export function findMissingConditionalField(
    fields: readonly PublicFieldDef[],
    values: Record<string, unknown>,
    touched: readonly string[],
): PublicFieldDef | undefined {
    return fields.find((field) => {
        if (!field.required || !field.visibleWhen) return false
        if (!touched.includes(field.key) && !touched.includes(field.visibleWhen.field)) return false
        if (!isPublicFieldVisible(field, fields, values)) return false
        const value = values[field.key]
        return value === undefined || value === null || String(value).trim() === ""
    })
}

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------

/** Sessão "persistente" do dndicas: 20 anos, renovada a cada 30 dias. */
export const AUTH_SESSION_MAX_AGE_DAYS_DEFAULT = 7300
export const AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT = 30

// ---------------------------------------------------------------------------
// Meta (WhatsApp Cloud API)
// ---------------------------------------------------------------------------

export const META_GRAPH_API_VERSION_DEFAULT = "v23.0"

export type MetaInboundMediaMode = "storage" | "reference"

export const META_INBOUND_MEDIA_MODE_OPTIONS = [
    { value: "storage", label: "Guardar no storage" },
    { value: "reference", label: "Só referência da Meta" },
] as const satisfies readonly FieldOption[]

// ---------------------------------------------------------------------------
// Pagamentos (ZC-23)
// ---------------------------------------------------------------------------

export type PaymentsGatewayChoice = "abacatepay" | "nenhum"

export const PAYMENTS_GATEWAY_OPTIONS = [
    { value: "abacatepay", label: "AbacatePay" },
    { value: "nenhum", label: "Nenhum" },
] as const satisfies readonly FieldOption[]

export type PaymentsModeChoice = "teste" | "producao"

export const PAYMENTS_MODE_OPTIONS = [
    { value: "teste", label: "Modo Teste" },
    { value: "producao", label: "Produção" },
] as const satisfies readonly FieldOption[]

/** Permissões que a chave de API do AbacatePay precisa ter (as de criação não dá para testar sem efeito). */
const PAYMENTS_KEY_PERMISSIONS_TEXT =
    "Permissões da chave: STORE:READ, PRODUCT:CREATE, PRODUCT:READ, PRODUCT:DELETE, CUSTOMER:CREATE, SUBSCRIPTION:CREATE, SUBSCRIPTION:READ, SUBSCRIPTION:DELETE, WEBHOOK:CREATE, WEBHOOK:READ e WEBHOOK:DELETE."

// ---------------------------------------------------------------------------
// O catálogo
// ---------------------------------------------------------------------------

export const INTEGRATIONS: readonly IntegrationDef[] = [
    {
        id: "auth",
        name: "Autenticação",
        description: "Login com conta Google (OAuth) na tela de entrada, duração da sessão e perfil padrão dos novos usuários",
        defaultEnvironment: "externo",
        viewKey: "integrations.auth.view",
        editKey: "integrations.auth.edit",
        exploreKey: "integrations.auth.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "clientId",
                label: "Client ID",
                description: "ID do cliente OAuth 2.0 (console.cloud.google.com › APIs e serviços › Credenciais). Vazio esconde o \"Entrar com Google\"",
                kind: "text",
                env: ["GOOGLE_CLIENT_ID"],
            },
            {
                key: "sessionMaxAgeDays",
                label: "Duração da sessão",
                description: "Por quanto tempo a pessoa continua logada sem entrar de novo",
                kind: "number",
                unit: "dias",
                defaultValue: AUTH_SESSION_MAX_AGE_DAYS_DEFAULT,
                min: 1,
                max: 36500,
                required: true,
            },
            {
                key: "sessionUpdateAgeDays",
                label: "Renovação da sessão",
                description: "De quanto em quanto tempo a sessão em uso é renovada",
                kind: "number",
                unit: "dias",
                defaultValue: AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT,
                min: 1,
                max: 365,
                required: true,
            },
        ],
        secretFields: [{ key: "clientSecret", label: "Client secret", env: ["GOOGLE_CLIENT_SECRET"] }],
    },
    {
        id: "pusher",
        name: "Pusher",
        description: "Eventos em tempo real para as telas do CRM",
        defaultEnvironment: "externo",
        viewKey: "integrations.pusher.view",
        editKey: "integrations.pusher.edit",
        exploreKey: "integrations.pusher.explore",
        streamsDebugOverPusher: false,
        publicFields: [
            {
                key: "mode",
                label: "Conexão",
                description: "Cluster do Pusher na nuvem ou servidor próprio compatível (ex.: Soketi)",
                kind: "segmented",
                options: PUSHER_MODE_OPTIONS,
                env: ["PUSHER_MODE"],
                defaultValue: "cluster",
                required: true,
            },
            { key: "appId", label: "App ID", kind: "text", env: ["PUSHER_APP_ID"], required: true },
            { key: "key", label: "Key", kind: "text", env: ["PUSHER_KEY"], required: true },
            {
                key: "cluster",
                label: "Cluster",
                kind: "text",
                env: ["PUSHER_CLUSTER"],
                defaultValue: "sa1",
                required: true,
                visibleWhen: { field: "mode", equals: "cluster" },
            },
            {
                key: "url",
                label: "URL do servidor",
                description: "Usada pelo servidor do CRM para publicar eventos",
                kind: "url",
                env: ["PUSHER_URL"],
                placeholder: "http://soketi:6001",
                required: true,
                urlOriginOnly: true,
                visibleWhen: { field: "mode", equals: "host" },
            },
            { key: "clientKey", label: "Key pública do cliente", description: "Vazio usa a mesma Key do servidor", kind: "text", env: ["NEXT_PUBLIC_PUSHER_KEY"] },
            {
                key: "clientCluster",
                label: "Cluster público do cliente",
                description: "Vazio usa o mesmo cluster do servidor",
                kind: "text",
                env: ["NEXT_PUBLIC_PUSHER_CLUSTER"],
                visibleWhen: { field: "mode", equals: "cluster" },
            },
            {
                key: "clientUrl",
                label: "URL pública do cliente",
                description: "Usada pelo navegador; vazio usa a URL do servidor",
                kind: "url",
                env: ["NEXT_PUBLIC_PUSHER_URL"],
                placeholder: "wss://soketi.exemplo.com.br",
                urlOriginOnly: true,
                visibleWhen: { field: "mode", equals: "host" },
            },
        ],
        secretFields: [{ key: "secret", label: "Secret", env: ["PUSHER_SECRET"], required: true }],
    },
    {
        id: "smtp",
        name: "SMTP",
        description: "Envio de e-mails transacionais",
        defaultEnvironment: "interno",
        viewKey: "integrations.smtp.view",
        editKey: "integrations.smtp.edit",
        exploreKey: "integrations.smtp.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            { key: "host", label: "Host", kind: "text", env: ["SMTP_HOST"], required: true },
            { key: "port", label: "Porta", kind: "number", env: ["SMTP_PORT"], defaultValue: 587, min: 1, max: 65535, required: true },
            { key: "user", label: "Usuário", kind: "text", env: ["SMTP_USER"] },
            { key: "from", label: "Remetente", kind: "text", env: ["SMTP_FROM", "FROM_EMAIL"], placeholder: "CRM <nao-responda@example.com>" },
        ],
        secretFields: [{ key: "password", label: "Senha", env: ["SMTP_PASS"] }],
    },
    {
        id: "storage_s3",
        name: "Storage S3",
        description: "Armazenamento de arquivos (logos das empresas, anexos) em MinIO/S3",
        defaultEnvironment: "interno",
        viewKey: "integrations.storage_s3.view",
        editKey: "integrations.storage_s3.edit",
        exploreKey: "integrations.storage_s3.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            { key: "endpoint", label: "Endpoint", kind: "url", env: ["S3_ENDPOINT"], required: true },
            {
                key: "publicEndpoint",
                label: "Endpoint público (navegador)",
                kind: "url",
                env: ["S3_PUBLIC_ENDPOINT"],
                placeholder: "http://localhost:9000",
                description: "Endereço do storage visto pelo navegador, usado nas URLs assinadas de upload, logos e mídias. Preencha quando o Endpoint for um nome interno (ex.: container Docker). Vazio = usa o Endpoint.",
            },
            { key: "region", label: "Região", kind: "text", env: ["S3_REGION"], defaultValue: "us-east-1", required: true },
            { key: "bucket", label: "Bucket", kind: "text", env: ["S3_BUCKET"], defaultValue: "default", required: true },
            { key: "signedUrlExpiresSeconds", label: "Expiração da URL assinada", kind: "number", unit: "s", defaultValue: 3600, min: 60, max: 604_800 },
        ],
        secretFields: [
            { key: "accessKey", label: "Access key", env: ["S3_ACCESS_KEY", "S3_ACCESS_KEY_ID"], required: true },
            { key: "secretKey", label: "Secret key", env: ["S3_SECRET_KEY", "S3_SECRET_ACCESS_KEY"], required: true },
        ],
    },
    {
        id: "crm_api",
        name: "API do CRM",
        description: "Documentação dos endpoints públicos por token (API de entrada)",
        defaultEnvironment: "interno",
        viewKey: "integrations.crm_api.view",
        editKey: "integrations.crm_api.edit",
        exploreKey: "integrations.crm_api.explore",
        managedSwaggerPath: PUBLIC_API_SPEC_PATH,
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        id: "crons",
        name: "Crons",
        description: "Rotinas agendadas executadas pelo próprio CRM (nunca campanhas)",
        defaultEnvironment: "interno",
        viewKey: "integrations.crons.view",
        editKey: "integrations.crons.edit",
        exploreKey: "integrations.crons.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            { key: "schedulerEnabled", label: "Agendador ativo", description: "Desligado, nenhuma rotina é disparada", kind: "boolean", defaultValue: true },
            {
                key: "internalBaseUrl",
                label: "URL base interna",
                description: "Vazio usa http://127.0.0.1 na porta do processo",
                kind: "url",
                placeholder: "http://127.0.0.1:3000",
            },
            { key: "jobs", label: "Rotinas", kind: "cron-jobs", defaultValue: DEFAULT_CRON_JOBS },
        ],
        secretFields: [{ key: "cronSecret", label: "Cron secret", description: "Bearer exigido pelas rotas /api/routines/*", env: ["CRON_SECRET"], required: true }],
    },
    {
        id: "cep",
        name: "Consulta de CEP",
        description: "Preenchimento do endereço pelo CEP no cadastro de clientes (formato ViaCEP)",
        defaultEnvironment: "externo",
        viewKey: "integrations.cep.view",
        editKey: "integrations.cep.edit",
        exploreKey: "integrations.cep.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "url",
                label: "URL da API",
                description: "Base no formato do ViaCEP (o CRM chama {URL}/{cep}/json/). Vazio desliga a busca e o endereço é preenchido à mão",
                kind: "url",
                env: ["CEP_API_URL"],
                placeholder: "https://viacep.com.br/ws",
            },
        ],
        secretFields: [],
    },
    {
        id: "exa",
        name: "Exa.ai",
        description: "Motor de busca na web do Agente Garimpeiro (prospecção de empresas)",
        defaultEnvironment: "externo",
        viewKey: "integrations.exa.view",
        editKey: "integrations.exa.edit",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "API key", description: "Chave do Exa.ai (dashboard.exa.ai › API Keys)", env: ["EXA_API_KEY"], required: true }],
    },
    {
        // ZC-63: cotação do dólar para os custos de IA em R$ (API Olinda do Banco Central, pública, sem credencial).
        // Dado da área de IA: as permissões são as da integração Inteligência artificial.
        id: "fx_ptax",
        name: "Cotação do dólar (PTAX)",
        description: "PTAX de venda do Banco Central, gravada por dia, para os custos de IA em R$",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [{ key: "baseUrl", label: "URL do serviço PTAX", description: "Serviço OData do Banco Central (Olinda)", kind: "url", defaultValue: FX_PTAX_DEFAULT_URL, placeholder: FX_PTAX_DEFAULT_URL, required: true }],
        secretFields: [],
    },
    {
        // ZC-63: preços de tabela de Anthropic, OpenAI e Gemini (público, sem credencial). Permissões da IA.
        id: "models_dev",
        name: "Preços de modelos (models.dev)",
        description: "Catálogo público de preços por modelo (Anthropic, OpenAI, Gemini) para o custo de tabela",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [{ key: "apiUrl", label: "URL do catálogo", description: "JSON com os modelos e os preços por 1M de tokens", kind: "url", defaultValue: MODELS_DEV_DEFAULT_CATALOG_URL, placeholder: MODELS_DEV_DEFAULT_CATALOG_URL, required: true }],
        secretFields: [],
    },
    {
        id: "ai",
        name: "Inteligência artificial",
        description: "Provedores de IA e os usos do CRM: Agente Atendente e Resumo",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        id: "ai_gemini",
        parent: "ai",
        name: "Google",
        description: "Google Gemini (Google AI Studio) pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "API key", description: "Chave do Google AI Studio; gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_openai",
        parent: "ai",
        name: "OpenAI",
        description: "Modelos da OpenAI (ou API compatível) pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [{ key: "baseUrl", label: "URL da API", description: "Vazio usa https://api.openai.com/v1", kind: "url", placeholder: "https://api.openai.com/v1" }],
        secretFields: [{ key: "apiKey", label: "API key", description: "Gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["OPENAI_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_anthropic",
        parent: "ai",
        name: "Anthropic",
        description: "Modelos Claude da Anthropic pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "API key", description: "Gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["ANTHROPIC_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_opencode_go",
        parent: "ai",
        name: "OpenCode Go",
        description: "Modelos da assinatura OpenCode Go (gateway do OpenCode) pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "Chave do OpenCode Go", description: "Chave oc_sk_… da assinatura Go (opencode.ai › Go); gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["OPENCODE_GO_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_deepseek",
        parent: "ai",
        name: "DeepSeek",
        description: "Modelos da DeepSeek pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "offPeakHolidays",
                label: "Feriados fora de pico",
                description:
                    "Feriados chineses em que o dia inteiro usa a tarifa fora de pico no custo de tabela: uma data AAAA-MM-DD por linha (calendário de Pequim). Já vem com os feriados oficiais de 2026 e 2027; acrescente os anos seguintes quando o Conselho de Estado publicar",
                kind: "textarea",
                defaultValue: DEEPSEEK_DEFAULT_HOLIDAYS_TEXT,
                placeholder: "2027-01-01\n2027-02-05",
            },
        ],
        secretFields: [{ key: "apiKey", label: "API key", description: "Gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["DEEPSEEK_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_command_code",
        parent: "ai",
        name: "Command Code",
        description: "Modelos do Command Code (Provider API: Claude, GPT, Gemini e modelos abertos) pela Vercel AI SDK",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "Chave do Command Code", description: "Chave da API do Command Code (commandcode.ai › Studio › API keys; todo plano exceto o Go); gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["COMMAND_CODE_API_KEY", "CMD_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_vercel_gateway",
        parent: "ai",
        name: "Vercel AI Gateway",
        description: "Modelos de vários provedores (provedor/modelo) por uma única chave, pela Vercel AI SDK, com o custo real de cada chamada",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "API key", description: "Chave do AI Gateway (Vercel › AI Gateway › API Keys); gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["AI_GATEWAY_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "ai_jev",
        parent: "ai",
        name: "JEV",
        description: "Modelo TypeSafe (JEV) de decisão estruturada, usado como ferramenta de decisão dos agentes (não gera texto)",
        defaultEnvironment: "externo",
        viewKey: "integrations.ai.view",
        editKey: "integrations.ai.edit",
        exploreKey: "integrations.ai.explore",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [{ key: "apiKey", label: "API key", description: "Chave da TypeSafe (console.typesafe.ai/keys); gerenciada na lista Chaves de API (várias em uso, em rodízio)", env: ["JEV_API_KEY", "TYPESAFE_API_KEY"], required: true, keyRing: true }],
    },
    {
        id: "atendimento",
        name: "Atendimento",
        description: "Preferências da tela de atendimento (conversas do WhatsApp)",
        defaultEnvironment: "interno",
        viewKey: "integrations.atendimento.view",
        editKey: "integrations.atendimento.edit",
        exploreKey: "integrations.atendimento.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "perfilNoBalao",
                label: "Perfil no balão da mensagem",
                description: "Onde o balão mostra \"Nome · Perfil\" de quem enviou",
                kind: "segmented",
                options: SERVICE_PERFIL_NO_BALAO_OPTIONS,
                defaultValue: "outros",
                required: true,
            },
        ],
        secretFields: [],
    },
    {
        id: "engramind",
        name: "Engramind",
        description: "Rede de memórias do Agente Atendente (canais global, por empresa e por contato)",
        defaultEnvironment: "externo",
        viewKey: "integrations.engramind.view",
        editKey: "integrations.engramind.edit",
        exploreKey: "integrations.engramind.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            { key: "baseUrl", label: "URL base", description: "Endereço do serviço Engramind", kind: "url", env: ["ENGRAMIND_BASE_URL"], placeholder: "https://engramind.exemplo.com", required: true },
            {
                key: "publicAppUrl",
                label: "URL pública do CRM",
                description: "Origem usada no webhook (/api/engramind/webhook). Vazio usa NEXT_PUBLIC_APP_URL",
                kind: "url",
                urlOriginOnly: true,
                placeholder: "https://crm.exemplo.com",
            },
        ],
        secretFields: [
            { key: "appToken", label: "Token do app", description: "Token kind: app do app zaturno, emitido no Opex", env: ["ENGRAMIND_APP_TOKEN"], required: true },
            { key: "webhookSecret", label: "Segredo do webhook", description: "Gravado pela configuração automática", managed: true },
            { key: "agentToken", label: "Token do Agente Atendente", description: "Gravado pela configuração automática", managed: true },
            { key: "assistantAgentToken", label: "Token do Agente Assistente", description: "Gravado pela configuração automática", managed: true },
            { key: "garimpeiroAgentToken", label: "Token do Agente Garimpeiro", description: "Gravado pela configuração automática", managed: true },
        ],
    },
    {
        id: "tema",
        name: "Tema",
        description: "Cor e marca da plataforma (login, hub e administração)",
        defaultEnvironment: "interno",
        viewKey: "integrations.tema.view",
        editKey: "integrations.tema.edit",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        id: "meta",
        name: "Meta",
        description: "WhatsApp Cloud API: webhook, mídia recebida e App do Zaturno (os números ficam em cada empresa)",
        defaultEnvironment: "externo",
        viewKey: "integrations.meta.view",
        editKey: "integrations.meta.edit",
        exploreKey: "integrations.meta.explore",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "graphApiVersion",
                label: "Versão da Graph API",
                description: "Versão usada em todas as chamadas à Meta (ex.: v23.0)",
                kind: "text",
                defaultValue: META_GRAPH_API_VERSION_DEFAULT,
                placeholder: META_GRAPH_API_VERSION_DEFAULT,
                required: true,
            },
            {
                key: "inboundMediaMode",
                label: "Mídia recebida",
                description: "Vale para todas as empresas. \"Só referência\" guarda o id da Meta e baixa quando alguém abre o arquivo (a Meta guarda a mídia por 30 dias).",
                kind: "segmented",
                options: META_INBOUND_MEDIA_MODE_OPTIONS,
                defaultValue: "storage",
                required: true,
            },
            {
                key: "zaturnoAppId",
                label: "App ID do Zaturno (embedded signup)",
                description: "Opcional. Só guardado nesta versão; será usado quando o cadastro do número vier do embedded signup.",
                kind: "text",
                placeholder: "Somente dígitos",
            },
        ],
        secretFields: [
            {
                key: "webhookVerifyToken",
                label: "Token de verificação do webhook",
                description: "O mesmo valor informado na Meta ao cadastrar o endereço do webhook (hub.verify_token)",
                required: true,
            },
            {
                key: "zaturnoAppSecret",
                label: "App Secret do Zaturno (embedded signup)",
                description: "Opcional. Também usado para validar a assinatura de eventos que não citam nenhum número cadastrado.",
            },
        ],
    },
    {
        // WhatsApp Web (ZC-47): servidor global da Evolution API; as instâncias ficam em cada empresa.
        id: "evolution",
        name: "Evolution API",
        description: "WhatsApp Web: servidor da Evolution API (as instâncias ficam em cada empresa)",
        defaultEnvironment: "externo",
        viewKey: "integrations.evolution.view",
        editKey: "integrations.evolution.edit",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "serverUrl",
                label: "Endereço do servidor",
                description: "URL da Evolution API que o Zaturno chama (ex.: https://evolution.exemplo.com.br)",
                kind: "url",
                placeholder: "https://evolution.exemplo.com.br",
                required: true,
            },
            {
                key: "webhookBaseUrl",
                label: "Endereço do Zaturno para a Evolution",
                description: "Opcional. Origem que a Evolution usa para entregar os eventos; vazio usa o endereço público do Zaturno.",
                kind: "url",
                urlOriginOnly: true,
                placeholder: "https://crm.exemplo.com.br",
            },
        ],
        secretFields: [
            {
                key: "apiKey",
                label: "Chave global",
                description: "AUTHENTICATION_API_KEY do servidor da Evolution API",
                required: true,
            },
        ],
    },
    {
        // Planos da página inicial (ZC-9): lista própria em `platform_plans`, na rota `/api/integrations/planos/settings`.
        id: "planos",
        name: "Planos",
        description: "Planos, preços e benefícios exibidos na página inicial",
        defaultEnvironment: "interno",
        viewKey: "integrations.planos.view",
        editKey: "integrations.planos.edit",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        // Termos de uso e política de privacidade versionados (ZC-9): `legal_versions`, rotas `/api/integrations/termos/versions`.
        id: "termos",
        name: "Termos e privacidade",
        description: "Termos de uso e política de privacidade, com versões e aceite obrigatório",
        defaultEnvironment: "interno",
        viewKey: "integrations.termos.view",
        editKey: "integrations.termos.edit",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        // Página de apresentação versionada (ZC-14): `landing_versions`, rotas `/api/integrations/landing/versions`.
        id: "landing",
        name: "Landing Page",
        description: "Textos, ordem das seções e partículas da página de apresentação, com versões",
        defaultEnvironment: "interno",
        viewKey: "integrations.landing.view",
        editKey: "integrations.landing.edit",
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        // Guias de primeiros passos por rota (ZC-24): `guides`/`guide_versions`, rotas `/api/integrations/guides/*`.
        id: "guides",
        name: "Guias",
        description: "Guias de primeiros passos de cada tela, falados pelo agente assistente, com realce dos elementos e versões",
        defaultEnvironment: "interno",
        viewKey: "integrations.guides.view",
        editKey: "integrations.guides.edit",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "janelaLargura",
                label: "Largura da janela do guia",
                description: "Largura do painel do guia no computador. No celular, o painel ocupa a largura da tela",
                kind: "number",
                unit: "px",
                defaultValue: GUIDE_WINDOW.largura.padrao,
                min: GUIDE_WINDOW.largura.min,
                max: GUIDE_WINDOW.largura.max,
                required: true,
            },
            {
                key: "janelaAltura",
                label: "Altura da janela do guia",
                description: "Altura máxima do painel do guia no computador e altura da conversa aberta pelo campo do guia",
                kind: "number",
                unit: "px",
                defaultValue: GUIDE_WINDOW.altura.padrao,
                min: GUIDE_WINDOW.altura.min,
                max: GUIDE_WINDOW.altura.max,
                required: true,
            },
        ],
        secretFields: [],
    },
    {
        // Cobrança da assinatura dos planos e das vagas adicionais (ZC-23). Gateway atrás do contrato
        // `src/lib/payments`; webhook registrado pelo card próprio (`/api/integrations/pagamentos/*`).
        id: "pagamentos",
        name: "Pagamentos",
        description: "Cobra a assinatura dos planos e as vagas adicionais pelo gateway escolhido",
        defaultEnvironment: "interno",
        viewKey: "integrations.pagamentos.view",
        editKey: "integrations.pagamentos.edit",
        streamsDebugOverPusher: true,
        publicFields: [
            {
                key: "gateway",
                label: "Gateway",
                description: "Com \"Nenhum\", os botões de assinar, contratar vagas, cancelar e gerenciar pagamento somem.",
                kind: "segmented",
                options: PAYMENTS_GATEWAY_OPTIONS,
                defaultValue: "abacatepay",
                required: true,
            },
            {
                key: "modo",
                label: "Modo",
                description:
                    "Modo Teste e Produção usam chaves, produtos, clientes e webhooks separados. Cada modo usa a própria chave, e as duas ficam guardadas.",
                kind: "segmented",
                options: PAYMENTS_MODE_OPTIONS,
                defaultValue: "teste",
                required: true,
            },
        ],
        secretFields: [
            {
                key: "apiKeyTeste",
                label: "Chave de API do Modo Teste",
                description: `Chave da API v2 que começa com abc_dev_. Obrigatória no Modo Teste. ${PAYMENTS_KEY_PERMISSIONS_TEXT}`,
                requiredWhen: { field: "modo", equals: "teste" },
            },
            {
                key: "apiKeyProducao",
                label: "Chave de API de produção",
                description: `Chave da API v2 que começa com abc_prod_. Obrigatória em Produção. ${PAYMENTS_KEY_PERMISSIONS_TEXT}`,
                requiredWhen: { field: "modo", equals: "producao" },
            },
            { key: "webhookSecretTeste", label: "Segredo do webhook (Modo Teste)", description: "Gerado pelo Zaturno ao registrar o webhook", managed: true },
            { key: "webhookSecretAnteriorTeste", label: "Segredo anterior do webhook (Modo Teste)", managed: true },
            { key: "webhookSecretProducao", label: "Segredo do webhook (Produção)", description: "Gerado pelo Zaturno ao registrar o webhook", managed: true },
            { key: "webhookSecretAnteriorProducao", label: "Segredo anterior do webhook (Produção)", managed: true },
        ],
    },
]

/** Integrações exibidas na lista principal (as filhas aparecem dentro da mãe). */
export const TOP_LEVEL_INTEGRATIONS = (): readonly IntegrationDef[] => INTEGRATIONS.filter((def) => !def.parent)

const BY_ID = new Map<string, IntegrationDef>(INTEGRATIONS.map((def) => [def.id, def]))

export function isIntegrationId(value: string): value is IntegrationId {
    return BY_ID.has(value)
}

export function getIntegrationDef(id: IntegrationId): IntegrationDef
export function getIntegrationDef(id: string): IntegrationDef | undefined
export function getIntegrationDef(id: string): IntegrationDef | undefined {
    return BY_ID.get(id)
}

/** Descrição do campo "Documentação Swagger (OpenAPI)", comum a todas as integrações. */
export const SWAGGER_URL_DESCRIPTION =
    "URL de uma documentação OpenAPI 3.x (JSON): a especificação (ex.: /openapi.json) ou a página do Swagger UI que a publica (ex.: /docs). Outros formatos não são aceitos."

export const INTEGRATION_VIEW_KEYS: readonly PermissionKey[] = [
    ...INTEGRATIONS.map((def) => def.viewKey),
    ...IN_DEVELOPMENT_INTEGRATIONS.map((item) => item.viewKey),
]

export const INTEGRATIONS_BASE_PATH = "/administracao/integracoes"

export function integrationPath(id: IntegrationId): string {
    return `${INTEGRATIONS_BASE_PATH}/${id}`
}

/** Rota de detalhe → permissão de visualização da integração. Usado pelo `RouteGuard`. */
export const INTEGRATION_ROUTE_REQUIREMENTS: Readonly<Record<string, readonly PermissionKey[]>> = Object.fromEntries(
    INTEGRATIONS.map((def) => [integrationPath(def.id), [def.viewKey]]),
)

export function integrationDebugChannel(id: IntegrationId): string {
    return `private-integration-${id}`
}

export const INTEGRATION_DEBUG_EVENT = "debug-log"

/**
 * Início/fim de um teste de conexão (manual ou automático), no mesmo canal privado do debug —
 * a autorização do canal já exige `integrations.<id>.view`. Payload: `IntegrationStatusEvent`.
 */
export const INTEGRATION_STATUS_EVENT = "status-updated"
