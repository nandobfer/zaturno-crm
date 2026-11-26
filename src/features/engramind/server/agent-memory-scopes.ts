import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { Contact } from "@/lib/db/models/Contact"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext, CompanyContext } from "@/lib/auth/context"
import { AuthorizationError } from "@/lib/auth/errors"
import { integrationChannel, publishCompanyEvent, publishToChannels } from "@/lib/pusher/channels"
import { AI_MEMORIES_UPDATED_EVENT, AI_MEMORY_AUDIT_ENTITY } from "@/features/ai/constants"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { findScopedClient } from "@/features/clients/services/client-access"
import { findScopedConversation } from "@/features/conversations/services/conversation-access"
import { assertCanConfigure } from "@/features/sales-agent/services/settings-service"
import { SALES_AGENT_MEMORIES_EVENT } from "@/features/sales-agent/constants"
import {
    AGENT_NAME,
    AGENT_SLUG,
    ASSISTANT_AGENT_SLUG,
    ASSISTANT_GLOBAL_CHANNEL,
    ASSISTANT_USER_MEMORY_LIMIT,
    CONTACT_MEMORY_LIMIT,
    GLOBAL_CHANNEL,
    assistantCompanyChannel,
    assistantUserChannel,
    companyChannel,
    contactChannel,
    parseMemoryChannel,
    GARIMPEIRO_AGENT_NAME,
    GARIMPEIRO_AGENT_SLUG,
    GARIMPEIRO_GLOBAL_CHANNEL,
    garimpeiroCompanyChannel,
} from "../constants"
import { GARIMPEIRO_MEMORIES_EVENT } from "@/features/garimpeiro/constants"
import type { AdminMemoryScope, CompanyMemoryScope } from "../display/agent-memory-scope"
import { agentChannelLabels } from "../display/channel-labels"
import type { AgentMemoryScope } from "./scoped-proxy"

/**
 * Escopos dos universos de memórias (ZC-36, SOMENTE servidor): monta os canais, as permissões, os tetos, a auditoria
 * e o aviso Pusher de cada universo a partir do que o servidor resolveu — nunca do que o navegador mandou.
 *
 * Empresa (`withCompanyRoute`: sessão, empresa do slug — 404 genérica — e termos):
 * - `empresa`: memórias da empresa do Agente Vendedor; ler e escrever com `sales_agent.configure` e todas as filiais;
 * - `cliente/<id>`: os canais de todos os contatos do cliente (`clients.view` + escopo do cliente); escrever com
 *   `conversations.contact_memories`, sem criação (só o agente cria);
 * - `conversa/<id>`: o canal do contato da conversa (`conversations.view` + escopo da conversa), mesma escrita.
 *
 * Administração: `integrations.ai.view` (ler) / `integrations.ai.edit` (escrever) E acesso a todas as empresas
 * (`companyAccess = "all"`), a mesma regra das memórias globais.
 */

/** Teto das memórias globais e da empresa (vendedor e assistente). */
export const AGENT_SCOPE_MEMORY_LIMIT = 50
const CONTACT_AUDIT_ENTITY = "MemoriaContato"

function companyNotify(companyId: string) {
    return async (channels: readonly string[]) => {
        const contacts = new Set<string>()
        let company = false
        for (const channel of channels) {
            const ref = parseMemoryChannel(channel)
            if (ref?.kind === "contato") contacts.add(ref.contactId)
            else if (ref?.kind === "empresa") company = true
        }
        if (company) await publishCompanyEvent({ companyId, filialId: null, event: SALES_AGENT_MEMORIES_EVENT, payload: {} })
        if (contacts.size) {
            const { notifyContactMemories } = await import("@/features/sales-agent/services/contact-memory-notify")
            for (const contactId of contacts) await notifyContactMemories(companyId, contactId)
        }
    }
}

const aiNotify = (escopo: string) => async () => {
    await publishToChannels([integrationChannel("ai")], AI_MEMORIES_UPDATED_EVENT, { escopo })
}

const actorOf = (auth: Pick<AuthContext, "userId" | "authId">) => ({ userId: auth.userId, authId: auth.authId })

export async function resolveCompanyMemoryScope(ctx: CompanyContext, scope: CompanyMemoryScope): Promise<AgentMemoryScope> {
    const companyId = ctx.companyId
    if (scope.kind === "garimpeiro") {
        // Agente Garimpeiro (ZC-50): o canal da empresa (ler com `garimpeiro.view`, editar com `garimpeiro.configure` e
        // todas as filiais) e o global só como referência, em leitura.
        if (!ctx.can("garimpeiro.view")) throw new AuthorizationError(403)
        const { assertCanConfigure: assertCanConfigureGarimpeiro } = await import("@/features/garimpeiro/services/settings-service")
        const canWrite = ctx.can("garimpeiro.configure") && (await assertCanConfigureGarimpeiro(ctx).then(() => true, () => false))
        await dbConnect()
        const company = await Company.findById(companyId).select("nome").lean<{ nome?: string } | null>()
        const channel = garimpeiroCompanyChannel(companyId)
        return {
            agent: "garimpeiro",
            agentSlug: GARIMPEIRO_AGENT_SLUG,
            agentName: GARIMPEIRO_AGENT_NAME,
            channels: [channel, GARIMPEIRO_GLOBAL_CHANNEL],
            createChannels: canWrite ? [channel] : [],
            writableChannels: [channel],
            canWrite,
            companyId,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditEntity: AI_MEMORY_AUDIT_ENTITY,
            auditScope: "garimpeiro-empresa",
            labels: agentChannelLabels({ garimpeiroGlobal: true, garimpeiroCompanies: [{ id: companyId, nome: company?.nome }] }),
            notify: async () => {
                const { publishGarimpeiroEvent } = await import("@/features/garimpeiro/services/events")
                await publishGarimpeiroEvent(companyId, GARIMPEIRO_MEMORIES_EVENT, {})
            },
            actor: actorOf(ctx.auth),
        }
    }
    if (scope.kind === "empresa") {
        await assertCanConfigure(ctx)
        await dbConnect()
        const company = await Company.findById(companyId).select("nome").lean<{ nome?: string } | null>()
        const channel = companyChannel(companyId)
        return {
            agent: "vendedor",
            agentSlug: AGENT_SLUG,
            agentName: AGENT_NAME,
            channels: [channel],
            createChannels: [channel],
            canWrite: true,
            companyId,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditEntity: AI_MEMORY_AUDIT_ENTITY,
            auditScope: "empresa",
            labels: agentChannelLabels({ companies: [{ id: companyId, nome: company?.nome }] }),
            notify: companyNotify(companyId),
            actor: actorOf(ctx.auth),
        }
    }
    let contacts: { id: string; nome?: string | null }[]
    if (scope.kind === "cliente") {
        if (!ctx.can("clients.view")) throw new AuthorizationError(403)
        const client = await findScopedClient(ctx, scope.clientId)
        await dbConnect()
        const rows = await Contact.find({ companyId, clientId: client._id }).select("_id nome").lean<{ _id: Types.ObjectId; nome?: string }[]>()
        contacts = rows.map((row) => ({ id: String(row._id), nome: row.nome }))
    } else {
        if (!ctx.can("conversations.view")) throw new AuthorizationError(403)
        const conversation = await findScopedConversation(ctx, scope.conversationId)
        await dbConnect()
        const contact = await Contact.findOne({ _id: conversation.contactId, companyId }).select("_id nome").lean<{ _id: Types.ObjectId; nome?: string } | null>()
        contacts = [{ id: String(conversation.contactId), nome: contact?.nome }]
    }
    return {
        agent: "vendedor",
        agentSlug: AGENT_SLUG,
        agentName: AGENT_NAME,
        channels: contacts.map((contact) => contactChannel(companyId, contact.id)),
        createChannels: [],
        canWrite: ctx.can("conversations.contact_memories"),
        companyId,
        limitOf: () => CONTACT_MEMORY_LIMIT,
        auditEntity: CONTACT_AUDIT_ENTITY,
        auditScope: "contato",
        labels: agentChannelLabels({ contacts: contacts.map((contact) => ({ ...contact, companyId })) }),
        notify: companyNotify(companyId),
        actor: actorOf(ctx.auth),
    }
}

export async function resolveAdminMemoryScope(auth: AuthContext, scope: AdminMemoryScope, intent: "read" | "write"): Promise<AgentMemoryScope> {
    if (auth.companyAccess !== "all" || !auth.can("integrations.ai.view")) throw new AuthorizationError(403)
    const canWrite = auth.can("integrations.ai.edit")
    if (intent === "write" && !canWrite) throw new AuthorizationError(403)
    const actor = actorOf(auth)
    if (scope.kind === "garimpeiro-global") {
        return {
            agent: "garimpeiro",
            agentSlug: GARIMPEIRO_AGENT_SLUG,
            agentName: GARIMPEIRO_AGENT_NAME,
            channels: [GARIMPEIRO_GLOBAL_CHANNEL],
            createChannels: [GARIMPEIRO_GLOBAL_CHANNEL],
            canWrite,
            companyId: null,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditEntity: AI_MEMORY_AUDIT_ENTITY,
            auditScope: "garimpeiro-global",
            labels: agentChannelLabels({ garimpeiroGlobal: true }),
            notify: aiNotify("garimpeiro-global"),
            actor,
        }
    }
    if (scope.kind === "vendedor") {
        return {
            agent: "vendedor",
            agentSlug: AGENT_SLUG,
            agentName: AGENT_NAME,
            channels: [GLOBAL_CHANNEL],
            createChannels: [GLOBAL_CHANNEL],
            canWrite,
            companyId: null,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditEntity: AI_MEMORY_AUDIT_ENTITY,
            auditScope: "global",
            labels: agentChannelLabels({ salesGlobal: true }),
            notify: aiNotify("global"),
            actor,
        }
    }
    const { assistantDisplayName } = await import("./bootstrap")
    const assistantName = await assistantDisplayName()
    const base = { agent: "assistente" as const, agentSlug: ASSISTANT_AGENT_SLUG, agentName: assistantName, canWrite, auditEntity: AI_MEMORY_AUDIT_ENTITY, actor }
    if (scope.kind === "assistente-global") {
        return {
            ...base,
            channels: [ASSISTANT_GLOBAL_CHANNEL],
            createChannels: [ASSISTANT_GLOBAL_CHANNEL],
            companyId: null,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditScope: "assistente-global",
            labels: agentChannelLabels({ assistantName, assistantGlobal: true }),
            notify: aiNotify("assistente-global"),
        }
    }
    await dbConnect()
    if (scope.kind === "assistente-empresa") {
        const company = await Company.findById(new Types.ObjectId(scope.companyId)).select("nome").lean<{ nome?: string } | null>()
        if (!company) throw new DomainError(404, "Empresa não encontrada", "NOT_FOUND")
        const channel = assistantCompanyChannel(scope.companyId)
        return {
            ...base,
            channels: [channel],
            createChannels: [channel],
            companyId: scope.companyId,
            limitOf: () => AGENT_SCOPE_MEMORY_LIMIT,
            auditScope: "assistente-empresa",
            labels: agentChannelLabels({ assistantName, assistantCompanies: [{ id: scope.companyId, nome: company.nome }] }),
            notify: aiNotify("assistente-empresa"),
        }
    }
    if (!(await User.exists({ _id: new Types.ObjectId(scope.userId) }))) throw new DomainError(404, "Pessoa não encontrada", "NOT_FOUND")
    const names = await userDisplayNames([scope.userId])
    const channel = assistantUserChannel(scope.userId)
    return {
        ...base,
        channels: [channel],
        createChannels: [channel],
        companyId: null,
        limitOf: () => ASSISTANT_USER_MEMORY_LIMIT,
        auditScope: "assistente-usuario",
        labels: agentChannelLabels({ assistantName, assistantUsers: [{ id: scope.userId, nome: names.get(scope.userId) }] }),
        notify: aiNotify("assistente-usuario"),
    }
}
