/**
 * Correção pontual de dados da Ingá Pneus (12/11/2026). Sem `--aplicar`, só mostra a prévia.
 *
 *   MONGODB_URI=mongodb://.../<database>?authSource=admin npx tsx scripts/corrigir-campanhas-e-leads-ingapneus.ts [--aplicar]
 *
 * 1. CMP-0007, CMP-0008 e CMP-0009: data final (`periodo.fim`) passa a 2026-11-30.
 * 2. CMP-0001, CMP-0002 e CMP-0003 (homologação/teste): exclui a campanha e os destinatários;
 *    mensagens, sessões do agente e leads que apontavam para ela perdem o vínculo (ficam sem campanha).
 * 3. Dois leads de teste: o com cliente (cotação COT-000001 + proposta 000001) e o sem cliente, em
 *    Prospecção. Exclui o lead, o histórico do lead, cotações e propostas; sessões do agente e
 *    destinatários de campanha perdem o vínculo.
 * 4. O cliente de teste desses leads e o contato avulso do lead sem cliente: exclui cliente, contatos,
 *    memórias, conversas (com mensagens, eventos e sessões do agente) e tira o cliente das
 *    listas/exclusões de campanha. Arquivos das mensagens no storage S3 não são apagados.
 *
 * Cada exclusão/alteração é auditada. Idempotente: rodar de novo não faz nada.
 */
import "dotenv/config"
import mongoose, { Types } from "mongoose"
// connectMongo, não dbConnect: dbConnect roda as migrações do código local no banco alvo.
import { connectMongo } from "../src/lib/db/connection"
import { recordAudit } from "../src/lib/audit/record"
import { SYSTEM_USER } from "../src/lib/db/plugins/audit.plugin"

const SLUG = "ingapneus"
const NOVO_FIM = "2026-11-30"
const CAMPANHAS_FIM = ["CMP-0007", "CMP-0008", "CMP-0009"]
const CAMPANHAS_EXCLUIR = ["CMP-0001", "CMP-0002", "CMP-0003"]
const LEADS_EXCLUIR = ["6ae4fc054f0d82f6cc890c60", "6ae4a77d875b767191769b43"]
const CLIENTE_EXCLUIR = "6ae4d9226161588801411c2e"
const CONTATO_EXCLUIR = "6ae4a77df9c6431f700a9602"

const ids = (list: Types.ObjectId[]) => ({ $in: [...list, ...list.map(String)] })

async function main() {
    const aplicar = process.argv.includes("--aplicar")
    if (!process.env.MONGODB_URI) throw new Error("Defina MONGODB_URI")
    await connectMongo()
    const db = mongoose.connection.db!
    console.log(`Database: ${db.databaseName} · ${aplicar ? "APLICANDO" : "prévia"}\n`)

    const company = await db.collection("companies").findOne({ slug: SLUG }, { projection: { _id: 1 } })
    if (!company) throw new Error(`Empresa "${SLUG}" não encontrada`)
    const companyId = company._id as Types.ObjectId
    const scope = { companyId: ids([companyId]) }
    const audit = (entidade: string, entidadeId: unknown, acao: "ATUALIZAR" | "EXCLUIR", antes: Record<string, unknown>, depois?: Record<string, unknown>) =>
        recordAudit({ companyId, userId: SYSTEM_USER, entidade, entidadeId: String(entidadeId), acao, antes, depois: { ...depois, motivo: "Correção de dados de 12/11/2026" } })

    // 1. Data final
    const fim = await db.collection("campaigns").find({ ...scope, codigo: { $in: CAMPANHAS_FIM } }).project({ codigo: 1, periodo: 1 }).toArray()
    for (const c of fim) {
        const atual = c.periodo?.fim
        console.log(`  data final  ${c.codigo}  ${atual} → ${NOVO_FIM}${atual === NOVO_FIM ? " (já está)" : ""}`)
        if (!aplicar || atual === NOVO_FIM) continue
        await db.collection("campaigns").updateOne({ _id: c._id }, { $set: { "periodo.fim": NOVO_FIM, updatedAt: new Date(), updatedBy: SYSTEM_USER } })
        await audit("Campanha", c._id, "ATUALIZAR", { periodo: c.periodo }, { periodo: { ...c.periodo, fim: NOVO_FIM } })
    }

    // 2. Campanhas de teste
    const campanhas = await db.collection("campaigns").find({ ...scope, codigo: { $in: CAMPANHAS_EXCLUIR } }).project({ codigo: 1, nome: 1, status: 1 }).toArray()
    const campIds = campanhas.map((c) => c._id as Types.ObjectId)
    const campRefs = {
        destinatários: await db.collection("campaign_recipients").countDocuments({ ...scope, campaignId: ids(campIds) }),
        mensagens: await db.collection("messages").countDocuments({ ...scope, campanhaId: ids(campIds) }),
        sessõesAgente: await db.collection("agent_sessions").countDocuments({ ...scope, campanhaId: ids(campIds) }),
        leads: await db.collection("leads").countDocuments({ ...scope, campanhaOrigemId: ids(campIds) }),
    }
    for (const c of campanhas) console.log(`  excluir     ${c.codigo}  ${c.nome} (${c.status})`)
    console.log(`              excluir destinatários: ${campRefs.destinatários} · desvincular mensagens: ${campRefs.mensagens}, sessões do agente: ${campRefs.sessõesAgente}, leads: ${campRefs.leads}`)

    // 3. Leads de teste
    const leadIds = LEADS_EXCLUIR.map((id) => new Types.ObjectId(id))
    const leads = await db.collection("leads").find({ ...scope, _id: { $in: leadIds } }).toArray()
    const foundLeadIds = leads.map((l) => l._id as Types.ObjectId)
    const leadRefs = {
        histórico: await db.collection("lead_events").countDocuments({ ...scope, leadId: ids(foundLeadIds) }),
        cotações: await db.collection("quotes").find({ ...scope, leadId: ids(foundLeadIds) }).project({ codigo: 1, status: 1 }).toArray(),
        propostas: await db.collection("proposals").find({ ...scope, leadId: ids(foundLeadIds) }).project({ numero: 1, status: 1 }).toArray(),
    }
    for (const l of leads) console.log(`  excluir     lead ${l._id}  etapa ${l.etapa} · cliente ${l.clientId ?? "-"} · contato ${l.contactId ?? "-"}`)
    console.log(`              excluir histórico: ${leadRefs.histórico} · cotações: ${leadRefs.cotações.map((q) => `${q.codigo} (${q.status})`).join(", ") || "-"} · propostas: ${leadRefs.propostas.map((p) => `${p.numero} (${p.status})`).join(", ") || "-"}`)

    // 4. Cliente de teste + contato avulso
    const cliente = await db.collection("clients").findOne({ ...scope, _id: new Types.ObjectId(CLIENTE_EXCLUIR) }, { projection: { _id: 1 } })
    const clienteIds = cliente ? [cliente._id as Types.ObjectId] : []
    const contatoIds = (
        await db.collection("contacts").find({ ...scope, $or: [{ clientId: ids(clienteIds) }, { _id: new Types.ObjectId(CONTATO_EXCLUIR) }] }).project({ _id: 1 }).toArray()
    ).map((c) => c._id as Types.ObjectId)
    const conversas = (
        await db.collection("conversations").find({ ...scope, $or: [{ clientId: ids(clienteIds) }, { contactId: ids(contatoIds) }] }).project({ _id: 1 }).toArray()
    ).map((c) => c._id as Types.ObjectId)
    const sessoes = { ...scope, $or: [{ clientId: ids(clienteIds) }, { conversationId: ids(conversas) }] }
    const clienteRefs = {
        mensagens: await db.collection("messages").countDocuments({ ...scope, conversationId: ids(conversas) }),
        eventos: await db.collection("conversation_events").countDocuments({ ...scope, conversationId: ids(conversas) }),
        sessõesAgente: await db.collection("agent_sessions").countDocuments(sessoes),
    }
    if (cliente) console.log(`  excluir     cliente ${cliente._id}`)
    for (const id of contatoIds) console.log(`  excluir     contato ${id}`)
    console.log(`              excluir conversas: ${conversas.length} (mensagens: ${clienteRefs.mensagens}, eventos: ${clienteRefs.eventos}) · sessões do agente: ${clienteRefs.sessõesAgente}`)

    if (!aplicar) {
        console.log("\nPrévia: nada foi gravado. Rode de novo com --aplicar.")
        return
    }

    // Vínculos primeiro, documento principal por último: se cair no meio, rodar de novo termina o serviço.
    const unset = (col: string, field: string, list: Types.ObjectId[]) =>
        db.collection(col).updateMany({ ...scope, [field]: ids(list) }, { $set: { [field]: null } })

    await unset("messages", "campanhaId", campIds)
    await unset("agent_sessions", "campanhaId", campIds)
    await unset("leads", "campanhaOrigemId", campIds)
    await db.collection("campaign_recipients").deleteMany({ ...scope, campaignId: ids(campIds) })
    for (const c of campanhas) {
        await db.collection("campaigns").deleteOne({ _id: c._id })
        await audit("Campanha", c._id, "EXCLUIR", { codigo: c.codigo, nome: c.nome, status: c.status })
    }

    await unset("agent_sessions", "leadId", foundLeadIds)
    await unset("campaign_recipients", "leadId", foundLeadIds)
    await db.collection("lead_events").deleteMany({ ...scope, leadId: ids(foundLeadIds) })
    for (const q of leadRefs.propostas) {
        await db.collection("proposals").deleteOne({ _id: q._id })
        await audit("Proposta", q._id, "EXCLUIR", { numero: q.numero, status: q.status })
    }
    for (const q of leadRefs.cotações) {
        await db.collection("quotes").deleteOne({ _id: q._id })
        await audit("Cotação", q._id, "EXCLUIR", { codigo: q.codigo, status: q.status })
    }
    for (const l of leads) {
        await db.collection("leads").deleteOne({ _id: l._id })
        await audit("Lead", l._id, "EXCLUIR", { etapa: l.etapa, clientId: l.clientId ? String(l.clientId) : null, contactId: l.contactId ? String(l.contactId) : null })
    }

    await db.collection("agent_sessions").deleteMany(sessoes)
    await db.collection("conversation_events").deleteMany({ ...scope, conversationId: ids(conversas) })
    await db.collection("messages").deleteMany({ ...scope, conversationId: ids(conversas) })
    for (const id of conversas) {
        await db.collection("conversations").deleteOne({ _id: id })
        await audit("Conversa", id, "EXCLUIR", {})
    }
    await db.collection("contact_memories").deleteMany({ ...scope, contactId: ids(contatoIds) })
    for (const id of contatoIds) {
        await db.collection("contacts").deleteOne({ _id: id })
        await audit("Contato", id, "EXCLUIR", {})
    }
    if (cliente) {
        await db.collection("client_memories").deleteMany({ ...scope, clientId: ids(clienteIds) })
        await db.collection("campaign_recipients").updateMany({ ...scope, clientId: ids(clienteIds) }, { $set: { clientId: null } })
        // Filtra pelo campo: $pull num caminho que passa por null (ex.: `segmento.lista: null`) dá erro.
        for (const field of ["segmento.lista.clientIds", "segmento.excluidos"]) {
            await db.collection("campaigns").updateMany({ ...scope, [field]: ids(clienteIds) }, { $pull: { [field]: ids(clienteIds) } as never })
        }
        await db.collection("clients").deleteOne({ _id: cliente._id })
        await audit("Cliente", cliente._id, "EXCLUIR", {})
    }
    console.log("\nAplicado, com auditoria.")
}

main()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
