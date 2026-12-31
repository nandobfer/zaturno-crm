import type { ILead } from "@/lib/db/models/Lead"
import { Conversation } from "@/lib/db/models/Conversation"
import { Message } from "@/lib/db/models/Message"
import { conversationScopeFilter } from "@/features/conversations/services/conversation-access"
import type { CompanyContext } from "@/lib/auth/context"
export const answerFilter = {
    direcao: "saida",
    autor: { $in: ["usuario", "agente"] },
    campanhaId: null,
    enviadaPeloCelular: { $ne: true },
    status: { $in: ["enviada", "entregue", "lida"] },
}
export async function attendance(ctx: CompanyContext, leads: ILead[], now: Date) {
    const result = new Map<string, boolean>()
    if (!ctx.can("conversations.view")) return result
    const companyId = ctx.companyId
    const open = leads.filter((l) => l.emAndamento)
    if (!open.length) return result
    const where = {
        companyId,
        $or: [
            { clientId: { $in: open.flatMap((l) => (l.clientId ? [l.clientId] : [])) } },
            { contactId: { $in: open.flatMap((l) => (l.contactId ? [l.contactId] : [])) } },
        ],
    }
    const [all, visible] = await Promise.all([
        Conversation.find(where, "contactId clientId").lean(),
        Conversation.distinct("_id", { $and: [where, await conversationScopeFilter(ctx)] }),
    ])
    const allowed = new Set(visible.map(String))
    const replies = await Message.aggregate<{ _id: unknown; last: Date }>([
        { $match: { companyId: leads[0].companyId, conversationId: { $in: visible }, ...answerFilter, enviadaEm: { $lte: now } } },
        { $group: { _id: "$conversationId", last: { $max: "$enviadaEm" } } },
    ])
    const last = new Map(replies.map((r) => [String(r._id), +r.last]))
    for (const l of open) {
        const related = all.filter(
            (c) => (l.clientId && String(l.clientId) === String(c.clientId)) || (l.contactId && String(l.contactId) === String(c.contactId)),
        )
        const replied = related.some((c) => (last.get(String(c._id)) ?? 0) >= +l.createdAt!)
        if (replied || related.every((c) => allowed.has(String(c._id)))) result.set(String(l._id), replied)
    }
    return result
}
