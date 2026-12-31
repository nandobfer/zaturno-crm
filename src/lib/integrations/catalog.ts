/**
 * Definições das integrações do CRM (ZC-71: contrato de `@nandobfer/integracoes`).
 *
 * Módulo PURO (sem servidor): a tela e o servidor usam as mesmas definições. O registro da central
 * (`src/features/integrations/registry/definitions.ts`) monta a lista com estas definições; Pusher, SMTP, Storage S3
 * e Crons partem das definições da biblioteca, com os campos (e as variáveis de ambiente legadas) daqui.
 *
 * Permissões: `permissions.view`/`edit`/`explore` são chaves do Perfix; testar e ver os logs exigem `view`, revelar
 * um campo privado exige `edit` e rodar rotina exige `integrations.crons.run` (`src/lib/integrations/runtime.ts`).
 * Sem `explore` (ex.: Tema, Autenticação, Pusher, SMTP e Storage S3, que saem da biblioteca com `apiDocs: false`), ninguém
 * explora.
 *
 * Precedência de valores: banco → variável de ambiente legada → padrão do código. Não há mais ambiente
 * (Interno/Externo) nem modo debug: o debug é sempre ativo (os campos antigos ficam no banco e não são lidos).
 */

import type { CronJobConfig as LibCronJobConfig, FieldOption, IntegrationDefinition } from "@nandobfer/integracoes"
import { cronsIntegration } from "@nandobfer/integracoes/crons"
import { pusherIntegration } from "@nandobfer/integracoes/pusher"
import { smtpIntegration } from "@nandobfer/integracoes/smtp"
import { storageS3Integration } from "@nandobfer/integracoes/storage-s3"
import { authIntegration } from "@nandobfer/integracoes/auth"
import { engramindIntegration } from "@nandobfer/integracoes/engramind"
import { exaIntegration } from "@nandobfer/integracoes/exa"
import { fxPtaxIntegration } from "@nandobfer/integracoes/fx-ptax"
import { modelsDevIntegration } from "@nandobfer/integracoes/models-dev"
import { pagamentosIntegration } from "@nandobfer/integracoes/pagamentos"
import { perfixIntegration } from "@nandobfer/integracoes/perfix"
import { temaIntegration } from "@nandobfer/integracoes/tema"
import { termosIntegration } from "@nandobfer/integracoes/termos"
import { planosIntegration } from "@nandobfer/integracoes/planos"
import { landingIntegration } from "@nandobfer/integracoes/landing"
import { guiasIntegration } from "@nandobfer/integracoes/guias"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { PUBLIC_API_SPEC_PATH } from "@/lib/public-api/paths"
import { GARIMPEIRO_JOB_ID } from "@/features/garimpeiro/constants"
import { aiIntegrations } from "@nandobfer/integracoes/ia"

export { GARIMPEIRO_JOB_ID }
export {
    EXPLORER_INTERNAL_BASE_URL,
    findMissingConditionalField,
    isPublicFieldVisible,
    SWAGGER_URL_DESCRIPTION,
    INTEGRATION_DEBUG_EVENT,
    INTEGRATION_STATUS_EVENT,
    integrationDebugChannel,
} from "@nandobfer/integracoes"
export type {
    ExplorerAdapterDef,
    FieldCondition,
    FieldOption,
    PublicFieldDef,
    PublicFieldKind,
    PublicFieldValue,
    SecretFieldDef,
    CronJobKind,
} from "@nandobfer/integracoes"

/** Tamanho do painel dos guias de primeiros passos (ZC-24), configurável na integração Guias (módulo `/guias`, ZC-76). */
export { GUIDE_WINDOW } from "@nandobfer/integracoes/guias"

export const INTEGRATION_IDS = [
    "auth",
    "perfix",
    "pusher",
    "smtp",
    "storage_s3",
    "crm_api",
    "crons",
    "cep",
    "ai_providers",
    "ai",
    "ai_opencode",
    "ai_gemini",
    "ai_anthropic",
    "ai_openai",
    "ai_deepseek",
    "ai_opencode_go",
    "ai_command_code",
    "ai_jev",
    "ai_vercel_gateway",
    "atendimento",
    "engramind",
    "tema",
    "meta",
    "evolution",
    "marketing",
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

/**
 * IA (ZC-75): "Provedores de IA" (`ai_providers`), "Agentes" (`ai`) e os provedores-filhos vêm do módulo `/ia` da
 * biblioteca (campos, teste, rotas, telas e rotinas do custo); os ids e os documentos são os de antes.
 */
export const AI_INTEGRATION_IDS = [
    "ai_providers",
    "ai",
    "ai_opencode",
    "ai_gemini",
    "ai_anthropic",
    "ai_openai",
    "ai_deepseek",
    "ai_opencode_go",
    "ai_command_code",
    "ai_jev",
    "ai_vercel_gateway",
] as const satisfies readonly IntegrationId[]
export type AiIntegrationId = (typeof AI_INTEGRATION_IDS)[number]
export const isAiIntegrationId = (id: string): id is AiIntegrationId => (AI_INTEGRATION_IDS as readonly string[]).includes(id)

/** Integrações que vêm de um módulo da biblioteca (campos, teste, rotas e telas do módulo; ZC-71). */
export const MODULE_INTEGRATION_IDS = ["auth", "perfix", "exa", "fx_ptax", "models_dev", "tema", "termos", "pagamentos", "engramind", "planos", "landing", "guides", ...AI_INTEGRATION_IDS] as const satisfies readonly IntegrationId[]
export type ModuleIntegrationId = (typeof MODULE_INTEGRATION_IDS)[number]
export const isModuleIntegrationId = (id: IntegrationId): id is ModuleIntegrationId => (MODULE_INTEGRATION_IDS as readonly string[]).includes(id)

/**
 * Chaves do Perfix de uma integração: ver e editar sempre; explorar só quando há API para documentar (nunca nas que a
 * biblioteca define com `apiDocs: false`).
 */
export interface IntegrationPermissionKeys {
    readonly view: PermissionKey
    readonly edit: PermissionKey
    readonly explore?: PermissionKey
}

/** Definição de uma integração do CRM: o contrato da biblioteca com o id e as chaves do Perfix tipados. */
export interface IntegrationDef extends Omit<IntegrationDefinition, "id" | "parent" | "permissions"> {
    readonly id: IntegrationId
    /** Integração-filha: só aparece dentro da integração-mãe (ex.: provedores de IA em `ai`). */
    readonly parent?: IntegrationId
    readonly permissions: IntegrationPermissionKeys
}

/**
 * Permissões da IA (ZC-75, D1): as chaves de antes valem para "Provedores de IA", "Agentes", cada provedor e as fontes
 * de custo (PTAX e models.dev). Quem via ou editava a "Inteligência artificial" vê ou edita as duas, no mesmo nível.
 */
const AI_PERMISSIONS: IntegrationPermissionKeys = { view: "integrations.ai.view", edit: "integrations.ai.edit", explore: "integrations.ai.explore" }

/** Definições do módulo `/ia` (os dois hubs e os provedores fixos), por id. */
const AI_DEFINITIONS: ReadonlyMap<string, IntegrationDefinition> = (() => {
    const { providersHub, agentsHub, providers } = aiIntegrations({
        providersPermissions: AI_PERMISSIONS,
        agentsHub: {
            name: "Agentes",
            description: "Agentes do Zaturno que usam IA (Atendente, Classificador, Garimpeiro, Assistente, Resumo, Transcrição e Leitura de documentos): provedor, modelo e reservas de cada um",
            permissions: AI_PERMISSIONS,
        },
    })
    // `/administracao/integracoes/ai/provedores` (aba "Provedores" de antes da ZC-75) leva aos provedores.
    const hub: IntegrationDefinition = { ...providersHub, legacyPaths: [...(providersHub.legacyPaths ?? []), "ai/provedores"] }
    return new Map([hub, agentsHub, ...providers].map((def) => [def.id, def]))
})()

// ---------------------------------------------------------------------------
// Crons
// ---------------------------------------------------------------------------

/** Rotina do agendador (o mesmo formato da biblioteca, com a janela de horário da ZC-64 no agendamento). */
export type CronJobConfig = LibCronJobConfig
export const HEALTH_CHECK_JOB_ID = "integrations-health-check"
export const PRICE_VIGENCIA_JOB_ID = "precos-virada-vigencia"
export const CLASSIFICADOR_JOB_ID = "classificador-classificar"
export const PORTFOLIO_COVERAGE_JOB_ID = "carteira-coberturas"
export const PORTFOLIO_RETURN_JOB_ID = "carteira-devolucao-bolsao"
export const PORTFOLIO_IMPORTANCE_JOB_ID = "carteira-importancia"
export const CONVERSATION_RESERVATION_JOB_ID = "conversa-reserva-vencida"
/** Retoma o encaminhamento das mensagens recebidas que parou no meio (ZC-90). */
export const INBOUND_ROUTING_JOB_ID = "atendimento-encaminhamento-pendente"
/** Prazos, retomada das associações e saneamento da origem publicitária (ZC-93). */
export const RECONCILIATION_JOB_ID="marketing-reconciliacao"
export const MARKETING_JOB_ID = "marketing-retencao"
/** Reconhece e avalia localmente as conversões dos eventos comerciais (ZC-95). */
export const MARKETING_CONVERSIONS_JOB_ID = "marketing-conversoes"
/** Envia, valida e acompanha as conversões do Google Ads (ZC-98). */
export const MARKETING_GOOGLE_ADS_JOB_ID = "marketing-google-ads"
/** Fila dos formulários da Meta: retoma recebimentos pendentes (ZC-96). */
export const MARKETING_LEAD_ADS_JOB_ID = "marketing-formularios-meta"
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

/** Tokens dos agentes do CRM no Engramind, gravados só pela configuração automática. */
export const ENGRAMIND_AGENT_TOKEN_FIELDS = [
    { key: "agentToken", label: "Token do Agente Atendente" },
    { key: "assistantAgentToken", label: "Token do Agente Assistente" },
    { key: "garimpeiroAgentToken", label: "Token do Agente Garimpeiro" },
] as const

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
        // Mensagens recebidas com o encaminhamento por terminar (ZC-90): falha transitória do banco, da IA ou da
        // atribuição à campanha. Retoma da etapa gravada (atribuir à campanha, Agente Atendente ou regra da carteira) para a
        // conversa não ficar sem destino. Não dispara nem agenda campanha. Sem pendência, não faz nada.
        id: INBOUND_ROUTING_JOB_ID,
        label: "Retomar o encaminhamento das mensagens recebidas (Agente Atendente ou carteira)",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Origem publicitária (ZC-93): retoma associações paradas (mesmo com o encaminhamento concluído), aplica os
        // prazos e saneia as mensagens antigas. O que venceu já não aparece nas telas antes desta limpeza.
        id: MARKETING_JOB_ID,
        label: "Aplicar os prazos e retomar as origens pendentes do Marketing",
        kind: "internal",
        schedule: { type: "interval", minutes: 5 },
        enabled: true,
    },
    {
        id: RECONCILIATION_JOB_ID,label:"Marketing — Reconciliação semanal",kind:"internal",schedule:{type:"weekly",days:[1],time:"06:00"},enabled:true,
    },
    {
        // Conversões (ZC-95): lê os fatos gravados no funil, nas cotações e na agenda. Só simulação local.
        id: MARKETING_CONVERSIONS_JOB_ID,
        label: "Marketing — Processar conversões",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Google Ads (ZC-98): só envia nos vínculos que a empresa ativou.
        id: MARKETING_GOOGLE_ADS_JOB_ID,
        label: "Marketing — Google Ads",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
        enabled: true,
    },
    {
        // Formulários da Meta (ZC-96): o recebimento já processa na hora; aqui voltam as retentativas e o que parou.
        id: MARKETING_LEAD_ADS_JOB_ID,
        label: "Marketing — Formulários da Meta",
        kind: "internal",
        schedule: { type: "interval", minutes: 1 },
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
        // Agentes › Agente Garimpeiro), que edita ESTA rotina. Com o global desligado, responde o motivo.
        id: GARIMPEIRO_JOB_ID,
        label: "Prospectar empresas (Agente Garimpeiro)",
        kind: "internal",
        schedule: { type: "interval", minutes: 30 },
        enabled: true,
    },
    // Custos de IA (ZC-63): a PTAX diária (`fx-ptax-daily`) e o uso diário das assinaturas (`ai-subscription-days`) são
    // rotinas do módulo `/ia` da biblioteca desde a ZC-75 (declaradas em "Provedores de IA", com os mesmos ids).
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
// Autenticação
// ---------------------------------------------------------------------------

/** Sessão "persistente" do dndicas: 20 anos, renovada a cada 30 dias (padrões do módulo `/auth`). */
export { AUTH_SESSION_MAX_AGE_DAYS_DEFAULT, AUTH_SESSION_UPDATE_AGE_DAYS_DEFAULT } from "@nandobfer/integracoes/auth"

// ---------------------------------------------------------------------------
// Meta (WhatsApp Cloud API)
// ---------------------------------------------------------------------------

export const META_GRAPH_API_VERSION_DEFAULT = "v23.0"

export type MetaInboundMediaMode = "storage" | "reference"

export const META_INBOUND_MEDIA_MODE_OPTIONS = [
    { value: "storage", label: "Guardar no storage" },
    { value: "reference", label: "Só referência da Meta" },
] as const satisfies readonly FieldOption[]

/** Cadastro incorporado (Embedded Signup, ZC-81): versão do SDK do JavaScript usada no `FB.init`. */
export const META_SDK_VERSION_DEFAULT = "v27.0"
export const META_SDK_VERSION_OPTIONS = [
    { value: "v27.0", label: "v27.0" },
    { value: "v26.0", label: "v26.0" },
    { value: "v25.0", label: "v25.0" },
    { value: "v24.0", label: "v24.0" },
    { value: "v23.0", label: "v23.0" },
] as const satisfies readonly FieldOption[]

/** ID da configuração do "Login do Facebook para Empresas" usada no `config_id` do `FB.login`. */
export const META_EMBEDDED_SIGNUP_CONFIG_ID_DEFAULT = "1471217707689297"

// ---------------------------------------------------------------------------
// Pagamentos (ZC-23)
// ---------------------------------------------------------------------------

export type PaymentsGatewayChoice = "abacatepay" | "nenhum"
export type PaymentsModeChoice = "teste" | "producao"
/** Opções do gateway e do modo (as do módulo `/pagamentos`). */
export { PAYMENTS_GATEWAY_OPTIONS, PAYMENTS_MODE_OPTIONS } from "@nandobfer/integracoes/pagamentos"

// ---------------------------------------------------------------------------
// O catálogo
// ---------------------------------------------------------------------------

/**
 * Entrada de uma integração que vem de um módulo da biblioteca: só o id, as permissões e os textos próprios do CRM
 * (os campos, o teste, as rotas e as telas são do módulo).
 */
type ModuleEntry = Pick<IntegrationDef, "id" | "permissions"> & Partial<Omit<IntegrationDef, "id" | "permissions">>

const CRM_INTEGRATIONS: readonly (IntegrationDef | ModuleEntry)[] = [
    {
        id: "auth",
        permissions: { view: "integrations.auth.view", edit: "integrations.auth.edit" },
    },
    {
        // ZC-71: biblioteca de permissões (versão, perfis e escopos) e o perfil padrão dos novos usuários (`auth_settings`).
        id: "perfix",
        permissions: { view: "integrations.perfix.view", edit: "integrations.perfix.edit" },
    },
    {
        id: "pusher",
        name: "Pusher",
        description: "Eventos em tempo real para as telas do CRM",
        permissions: { view: "integrations.pusher.view", edit: "integrations.pusher.edit" },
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
        permissions: { view: "integrations.smtp.view", edit: "integrations.smtp.edit" },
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
        permissions: { view: "integrations.storage_s3.view", edit: "integrations.storage_s3.edit" },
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
        permissions: { view: "integrations.crm_api.view", edit: "integrations.crm_api.edit", explore: "integrations.crm_api.explore" },
        managedSwaggerPath: PUBLIC_API_SPEC_PATH,
        streamsDebugOverPusher: true,
        publicFields: [],
        secretFields: [],
    },
    {
        id: "crons",
        name: "Crons",
        description: "Rotinas agendadas executadas pelo próprio CRM (nunca campanhas)",
        permissions: { view: "integrations.crons.view", edit: "integrations.crons.edit", explore: "integrations.crons.explore" },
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
        permissions: { view: "integrations.cep.view", edit: "integrations.cep.edit", explore: "integrations.cep.explore" },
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
        description: "Motor de busca na web do Agente Garimpeiro (prospecção de empresas)",
        permissions: { view: "integrations.exa.view", edit: "integrations.exa.edit" },
    },
    {
        // ZC-63: cotação do dólar para os custos de IA em R$ (API Olinda do Banco Central, pública, sem credencial).
        // Dado da área de IA: as permissões são as de Provedores de IA e Agentes.
        id: "fx_ptax",
        description: "PTAX de venda do Banco Central, gravada por dia, para os custos de IA em R$",
        permissions: AI_PERMISSIONS,
    },
    {
        // ZC-63: preços de tabela de Anthropic, OpenAI e Gemini (público, sem credencial). Permissões da IA.
        id: "models_dev",
        permissions: AI_PERMISSIONS,
    },
    // ZC-75: "Provedores de IA", "Agentes" e os provedores-filhos (módulo `/ia`), com as permissões de sempre.
    ...AI_INTEGRATION_IDS.map((id) => ({ id, permissions: AI_PERMISSIONS })),
    {
        id: "atendimento",
        name: "Atendimento",
        description: "Preferências da tela de atendimento (conversas do WhatsApp)",
        permissions: { view: "integrations.atendimento.view", edit: "integrations.atendimento.edit", explore: "integrations.atendimento.explore" },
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
        description: "Rede de memórias do Agente Atendente (canais global, por empresa e por contato)",
        permissions: { view: "integrations.engramind.view", edit: "integrations.engramind.edit", explore: "integrations.engramind.explore" },
    },
    {
        id: "tema",
        description: "Cor e marca da plataforma (login, hub e administração)",
        permissions: { view: "integrations.tema.view", edit: "integrations.tema.edit" },
    },
    {
        id: "meta",
        name: "Meta",
        description: "WhatsApp Cloud API: webhook, mídia recebida e App do Zaturno (os números ficam em cada empresa)",
        permissions: { view: "integrations.meta.view", edit: "integrations.meta.edit", explore: "integrations.meta.explore" },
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
                label: "App ID do Zaturno",
                description: "App do Zaturno na Meta: usado no FB.init do Cadastro incorporado e na troca do código pelo token do número.",
                kind: "text",
                placeholder: "Somente dígitos",
            },
            {
                key: "sdkVersion",
                label: "Versão do SDK do JavaScript",
                description: "Versão do SDK da Meta carregado na tela de números para o Cadastro incorporado (FB.init).",
                kind: "select",
                options: META_SDK_VERSION_OPTIONS,
                defaultValue: META_SDK_VERSION_DEFAULT,
                required: true,
            },
            {
                key: "embeddedSignupConfigId",
                label: "Config ID do Cadastro incorporado",
                description: "ID da configuração do Login do Facebook para Empresas usada para abrir o Cadastro incorporado (config_id).",
                kind: "text",
                defaultValue: META_EMBEDDED_SIGNUP_CONFIG_ID_DEFAULT,
                placeholder: META_EMBEDDED_SIGNUP_CONFIG_ID_DEFAULT,
            },
            {
                key: "leadAdsConfigId",
                label: "Config ID dos formulários (Lead Ads)",
                description: "ID da configuração do Login do Facebook para Empresas usada para conectar páginas e receber os formulários instantâneos. Separada da do Cadastro incorporado.",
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
                label: "App Secret do Zaturno",
                description: "Troca o código do Cadastro incorporado pelo token do número e valida a assinatura de eventos que não citam nenhum número cadastrado. Trocar este segredo exige reconectar os números do Cadastro incorporado.",
            },
            {
                key: "leadAdsVerifyToken",
                label: "Token de verificação dos formulários (Lead Ads)",
                description: "O mesmo valor informado na Meta ao cadastrar o webhook de Página em /api/webhooks/meta-lead-ads (hub.verify_token)",
            },
        ],
    },
    {
        // WhatsApp Web (ZC-47): servidor global da Evolution API; as instâncias ficam em cada empresa.
        id: "evolution",
        name: "Evolution API",
        description: "WhatsApp Web: servidor da Evolution API (as instâncias ficam em cada empresa)",
        permissions: { view: "integrations.evolution.view", edit: "integrations.evolution.edit" },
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
        // Marketing (ZC-93): os prazos ficam na política versionada (`marketing_policies`), fora dos campos da central.
        id: "marketing",
        name: "Marketing",
        description: "Aplicativo do Google Ads e prazos globais da autorização publicitária e da retenção dos dados de origem dos leads",
        permissions: { view: "integrations.marketing.view", edit: "integrations.marketing.edit" },
        streamsDebugOverPusher: true,
        apiDocs: false,
        publicFields: [
            {
                key: "googleAdsClientId",
                label: "Google Ads: ID do cliente OAuth",
                description: "Do aplicativo no Google Cloud usado só para o Google Ads. Não é o do login do CRM.",
                kind: "text",
                placeholder: "000000000000-xxxx.apps.googleusercontent.com",
            },
        ],
        secretFields: [
            {
                key: "googleAdsClientSecret",
                label: "Google Ads: chave secreta do cliente",
                description: "Trocar esta chave pelo segredo de outro aplicativo exige que as empresas reconectem as contas.",
            },
        ],
    },
    {
        // Planos da página inicial (ZC-9; módulo `/planos` da biblioteca desde a ZC-76): `platform_plans`, rota `planos/settings`.
        id: "planos",
        name: "Planos",
        description: "Planos, preços e benefícios exibidos na página inicial",
        permissions: { view: "integrations.planos.view", edit: "integrations.planos.edit" },
    },
    {
        id: "termos",
        permissions: { view: "integrations.termos.view", edit: "integrations.termos.edit" },
    },
    {
        // Página de apresentação versionada (ZC-14; módulo `/landing` desde a ZC-76): `landing_versions`, rota `landing/versions`.
        id: "landing",
        name: "Landing Page",
        description: "Textos, ordem das seções e partículas da página de apresentação, com versões",
        permissions: { view: "integrations.landing.view", edit: "integrations.landing.edit" },
    },
    {
        // Guias de primeiros passos por rota (ZC-24; módulo `/guias` desde a ZC-76): `guides`/`guide_versions`, rotas
        // `guides/*`; os campos da janela (`janelaLargura`, `janelaAltura`) são os do módulo, com as mesmas chaves.
        id: "guides",
        name: "Guias",
        description: "Guias de primeiros passos de cada tela, falados pelo agente assistente, com realce dos elementos e versões",
        permissions: { view: "integrations.guides.view", edit: "integrations.guides.edit" },
    },
    {
        // Cobrança da assinatura dos planos e das vagas adicionais (ZC-23). Gateway atrás do contrato do módulo
        // `@nandobfer/integracoes/pagamentos`; webhook registrado pelo card próprio (`/api/integrations/pagamentos/*`).
        id: "pagamentos",
        description: "Cobra a assinatura dos planos e as vagas adicionais pelo gateway escolhido",
        permissions: { view: "integrations.pagamentos.view", edit: "integrations.pagamentos.edit" },
    },
]

/**
 * Pusher, SMTP, Storage S3 e Crons partem da definição da biblioteca (origem "Biblioteca" na lista; os ids e os
 * campos são os mesmos), com os textos, as permissões e as variáveis de ambiente legadas do CRM. As rotinas do
 * CRM entram como declarações da integração Crons, na ordem de `DEFAULT_CRON_JOBS`.
 */
function fromLibrary(def: IntegrationDef | ModuleEntry): IntegrationDef {
    const { id, ...overrides } = def
    const fromModule = (definition: IntegrationDefinition) => ({ ...definition, id }) as IntegrationDef
    if (isAiIntegrationId(id)) return fromModule(AI_DEFINITIONS.get(id)!)
    switch (id) {
        case "auth":
            return fromModule(authIntegration(overrides))
        case "perfix":
            return fromModule(perfixIntegration(overrides))
        case "exa":
            return fromModule(exaIntegration(overrides))
        case "fx_ptax":
            return fromModule(fxPtaxIntegration(overrides))
        case "models_dev":
            return fromModule(modelsDevIntegration(overrides))
        case "tema":
            return fromModule(temaIntegration(overrides))
        case "termos":
            return fromModule(termosIntegration(overrides))
        case "pagamentos":
            return fromModule(pagamentosIntegration(overrides))
        case "planos":
            return fromModule(planosIntegration(overrides))
        case "landing":
            return fromModule(landingIntegration(overrides))
        case "guides":
            return fromModule(guiasIntegration(overrides))
        case "engramind":
            return fromModule(
                engramindIntegration({
                    ...overrides,
                    agentTokens: ENGRAMIND_AGENT_TOKEN_FIELDS,
                    fieldEnv: { baseUrl: ["ENGRAMIND_BASE_URL"], appToken: ["ENGRAMIND_APP_TOKEN"] },
                    fieldTexts: {
                        publicAppUrl: { label: "URL pública do CRM", description: "Origem usada no webhook (/api/engramind/webhook). Vazio usa NEXT_PUBLIC_APP_URL", placeholder: "https://crm.exemplo.com" },
                        appToken: { description: "Token kind: app do app zaturno, emitido no Opex" },
                    },
                }),
            )
        case "pusher":
            return { ...pusherIntegration(overrides), id } as IntegrationDef
        case "smtp":
            return { ...smtpIntegration(overrides), id } as IntegrationDef
        case "storage_s3":
            return { ...storageS3Integration(overrides), id } as IntegrationDef
        case "crons":
            return { ...cronsIntegration({ ...overrides, jobs: DEFAULT_CRON_JOBS.map((job) => ({ job })) }), id } as IntegrationDef
        default:
            return def as IntegrationDef
    }
}

export const INTEGRATIONS: readonly IntegrationDef[] = CRM_INTEGRATIONS.map(fromLibrary)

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
export const INTEGRATION_VIEW_KEYS: readonly PermissionKey[] = INTEGRATIONS.map((def) => def.permissions.view)

export const INTEGRATIONS_BASE_PATH = "/administracao/integracoes"

export function integrationPath(id: IntegrationId): string {
    return `${INTEGRATIONS_BASE_PATH}/${getIntegrationDef(id).path ?? id}`
}

/** Rota de detalhe → permissão de visualização da integração. Usado pelo `RouteGuard`. */
export const INTEGRATION_ROUTE_REQUIREMENTS: Readonly<Record<string, readonly PermissionKey[]>> = Object.fromEntries(
    INTEGRATIONS.map((def) => [integrationPath(def.id), [def.permissions.view]]),
)
