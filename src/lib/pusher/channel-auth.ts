/**
 * Regras de autorização dos canais privados do Pusher (contracts/realtime.md).
 *
 * - `private-company-{companyId}-all`: vínculo com a empresa ativa + permissão de algum recurso
 *   da empresa + escopo `filial` GLOBAL (cargo sem restrição de filial).
 * - `private-company-{companyId}-branch-{branchId}`: vínculo + permissão + filial no escopo.
 * - `private-company-{companyId}-conversation-{id}`: vínculo + `conversations.view` + conversa
 *   dentro de todos os escopos (delegado ao verificador de conversa).
 * - `private-company-{companyId}-marketing`: vínculo + `marketing.view` ou `marketing.configure` (páginas e formulários).
 * - `private-company-{companyId}-marketing-receipts`: idem + escopos `filial` e `carteira` GLOBAIS (os recebimentos sem
 *   oportunidade não têm filial). Com o sufixo `-{filial}-{responsavel}`: `marketing.view` + `funnel.view` e a filial e o
 *   responsável da oportunidade no escopo de quem assina (`receiptChannels`, a mesma regra da consulta).
 * - `private-user-{userId}`: o próprio usuário (id do Mongo).
 * - `private-integration-{id}`: a permissão de ver declarada na integração (em geral `integrations.{id}.view`; as de IA,
 *   `ai_providers`, `ai` e os provedores customizados `ai_custom_<slug>`, usam `integrations.ai.view`) — canal GLOBAL,
 *   sem dado de empresa.
 * - `private-learning`: `learning.manage` (painel de cursos do Aprender; canal GLOBAL).
 * - `private-learning-catalog`: qualquer usuário autenticado (área dos alunos do Aprender; canal GLOBAL,
 *   payload mínimo `{ tipo, cursoId? }`, sem progresso).
 * - `private-platform-theme`: qualquer usuário autenticado (Tema da plataforma; canal GLOBAL, payload
 *   `{ version }`: a tela recarrega o layout com a cor e os logos novos).
 * - `private-assistant`: qualquer usuário autenticado (aparência do Agente Assistente; canal GLOBAL, payload
 *   vazio: o chat relê o status e o avatar das respostas muda).
 *
 * `companyId` é lido do NOME do canal e conferido contra os vínculos; nada vem do corpo.
 */

import { restrictedScopes } from "@nandobfer/perfix"
import type { AuthContext, CompanyContext } from "@/lib/auth/context"
import { getIntegrationDef, isIntegrationId } from "@/lib/integrations/catalog"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { receiptChannels } from "@/features/marketing/meta-lead-ads/services/audience"
import { scopes } from "@/lib/permissions/scopes"
import { ASSISTANT_APPEARANCE_CHANNEL, LEARNING_CATALOG_CHANNEL, LEARNING_CHANNEL, PLATFORM_THEME_CHANNEL } from "./channel-names"

export const COMPANY_RESOURCE_VIEW_KEYS: readonly PermissionKey[] = [
    "dashboard.view",
    "funnel.view",
    "conversations.view",
    "clients.view",
    "campaigns.view",
    "offers.view",
    "products.view",
    "proposals.view",
    "settings.sales.view",
    "settings.products.view",
    "sales_agent.view",
    "sales_agent.configure",
    // Agente Garimpeiro (ZC-50): configuração e execuções da empresa.
    "garimpeiro.view",
    // Meu plano (ZC-12): consumo e troca do plano da empresa.
    "company_plan.view",
]

export type ParsedChannel =
    | { kind: "company-all"; companyId: string }
    | { kind: "company-branch"; companyId: string; branchId: string }
    | { kind: "company-conversation"; companyId: string; conversationId: string }
    | { kind: "company-marketing"; companyId: string; receipts: boolean }
    | { kind: "user"; userId: string }
    | { kind: "integration"; integrationId: string }
    | { kind: "learning" }
    | { kind: "learning-catalog" }
    | { kind: "platform-theme" }
    | { kind: "assistant-appearance" }
    | { kind: "unknown" }

const OBJECT_ID = "[a-f0-9]{24}"
const AI_CUSTOM_INTEGRATION = /^ai_custom_[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
const COMPANY_ALL = new RegExp(`^private-company-(${OBJECT_ID})-all$`)
const COMPANY_BRANCH = new RegExp(`^private-company-(${OBJECT_ID})-branch-(${OBJECT_ID})$`)
const COMPANY_CONVERSATION = new RegExp(`^private-company-(${OBJECT_ID})-conversation-(${OBJECT_ID})$`)
const COMPANY_MARKETING = new RegExp(`^private-company-(${OBJECT_ID})-marketing(-receipts(?:-(?:${OBJECT_ID}|all)-(?:${OBJECT_ID}|all|none))?)?$`)

export function parseChannel(channel: string): ParsedChannel {
    if (channel === LEARNING_CHANNEL) return { kind: "learning" }
    if (channel === LEARNING_CATALOG_CHANNEL) return { kind: "learning-catalog" }
    if (channel === PLATFORM_THEME_CHANNEL) return { kind: "platform-theme" }
    if (channel === ASSISTANT_APPEARANCE_CHANNEL) return { kind: "assistant-appearance" }
    let match = COMPANY_ALL.exec(channel)
    if (match) return { kind: "company-all", companyId: match[1]! }
    match = COMPANY_BRANCH.exec(channel)
    if (match) return { kind: "company-branch", companyId: match[1]!, branchId: match[2]! }
    match = COMPANY_CONVERSATION.exec(channel)
    if (match) return { kind: "company-conversation", companyId: match[1]!, conversationId: match[2]! }
    match = COMPANY_MARKETING.exec(channel)
    if (match) return { kind: "company-marketing", companyId: match[1]!, receipts: Boolean(match[2]) }
    if (channel.startsWith("private-user-")) return { kind: "user", userId: channel.slice("private-user-".length) }
    if (channel.startsWith("private-integration-")) {
        return { kind: "integration", integrationId: channel.slice("private-integration-".length) }
    }
    return { kind: "unknown" }
}

export interface ChannelAuthDeps {
    /** Resolve o contexto da empresa pelo id (empresa ativa + vínculo), ou `null`. */
    companyContextById(auth: AuthContext, companyId: string): Promise<CompanyContext | null>
    /** A conversa existe na empresa e está dentro de todos os escopos do usuário? */
    canAccessConversation(ctx: CompanyContext, conversationId: string): Promise<boolean>
}

function filialIsGlobal(auth: AuthContext): boolean {
    return !restrictedScopes(scopes, auth.roles).includes("filial")
}

export async function isChannelAuthorized(
    auth: AuthContext,
    channel: string,
    deps: ChannelAuthDeps,
): Promise<boolean> {
    const parsed = parseChannel(channel)

    switch (parsed.kind) {
        case "user":
            return parsed.userId === auth.userId
        case "integration":
            if (isIntegrationId(parsed.integrationId)) return auth.can(getIntegrationDef(parsed.integrationId).permissions.view)
            // Provedor de IA customizado (ZC-75): criado em tempo de execução, com as permissões de "Provedores de IA".
            return AI_CUSTOM_INTEGRATION.test(parsed.integrationId) && auth.can(getIntegrationDef("ai_providers").permissions.view)
        case "learning":
            return auth.can("learning.manage")
        case "learning-catalog":
        case "platform-theme":
        case "assistant-appearance":
            return true
        // Permissões e escopos DENTRO da empresa (`ctx.auth`): perfis por empresa (ZC-17) e a concessão do plano a quem
        // criou a empresa no autocadastro (ZC-23, D24).
        case "company-all": {
            const ctx = await deps.companyContextById(auth, parsed.companyId)
            if (!ctx || !ctx.auth.canAny(COMPANY_RESOURCE_VIEW_KEYS)) return false
            return filialIsGlobal(ctx.auth)
        }
        case "company-branch": {
            const ctx = await deps.companyContextById(auth, parsed.companyId)
            if (!ctx || !ctx.auth.canAny(COMPANY_RESOURCE_VIEW_KEYS)) return false
            return filialIsGlobal(ctx.auth) || ctx.filialIds.includes(parsed.branchId)
        }
        case "company-conversation": {
            const ctx = await deps.companyContextById(auth, parsed.companyId)
            if (!ctx || !ctx.auth.can("conversations.view")) return false
            return deps.canAccessConversation(ctx, parsed.conversationId)
        }
        case "company-marketing": {
            const ctx = await deps.companyContextById(auth, parsed.companyId)
            if (!ctx || !ctx.auth.canAny(["marketing.view", "marketing.configure"])) return false
            return !parsed.receipts || (await receiptChannels(ctx)).includes(channel)
        }
        default:
            return false
    }
}
