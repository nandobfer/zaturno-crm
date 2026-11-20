import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AuditLog, type IAuditLog } from "@/lib/db/models/AuditLog"
import { Branch } from "@/lib/db/models/Branch"
import { Contact } from "@/lib/db/models/Contact"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { ClientAddressDto, ClientHistoryEntryDto } from "../types"
import { formatAddress } from "../utils/address"
import { findScopedClient } from "./client-access"

/** Quantas alterações o "Histórico de alterações" mostra (as mais recentes). */
export const CLIENT_HISTORY_LIMIT = 50

const FIELD_LABELS: Record<string, string> = {
    documento: "Documento",
    razaoSocial: "Razão social",
    nomeFantasia: "Nome fantasia",
    cidade: "Cidade",
    uf: "UF",
    email: "E-mail",
    endereco: "Endereço",
    filialId: "Filial",
    vendedorId: "Vendedor",
    nome: "Nome",
    cargo: "Cargo",
    celular: "Celular",
    telefone: "Telefone",
    principal: "Principal",
}

type Names = { branches: Map<string, string>; users: Map<string, string> }

function show(campo: string, value: unknown, names: Names): string | null {
    if (value === null || value === undefined || value === "") return null
    if (campo === "filialId") return names.branches.get(String(value)) ?? "Filial removida"
    if (campo === "vendedorId") return names.users.get(String(value)) ?? "Usuário removido"
    if (campo === "endereco") return formatAddress(value as ClientAddressDto)
    if (typeof value === "boolean") return value ? "Sim" : "Não"
    return typeof value === "object" ? JSON.stringify(value) : String(value)
}

function changes(antes: Record<string, unknown> = {}, depois: Record<string, unknown> = {}, names: Names) {
    return Object.keys(depois)
        .filter((campo) => campo in FIELD_LABELS)
        .map((campo) => ({ campo: FIELD_LABELS[campo]!, de: show(campo, antes[campo], names), para: show(campo, depois[campo], names) }))
}

/** Uma linha da `audit_logs` do cliente ou de um contato dele → entrada do histórico (`null` = não mostra). */
export function describeAuditEntry(log: Pick<IAuditLog, "entidade" | "acao" | "dadosAnteriores" | "dadosNovos">, names: Names): Pick<ClientHistoryEntryDto, "titulo" | "alteracoes"> | null {
    const antes = log.dadosAnteriores ?? {}
    const depois = log.dadosNovos ?? {}
    if (log.entidade === "Cliente") {
        if (log.acao === "CRIAR") return { titulo: "Cliente cadastrado", alteracoes: [] }
        if (log.acao === "OPT_OUT") return { titulo: "Opt-out registrado: não recebe campanhas", alteracoes: [] }
        if (log.acao === "ATUALIZAR") {
            const alteracoes = changes(antes, depois, names)
            if ("campos" in depois) alteracoes.push({ campo: "Campos da empresa", de: null, para: Object.keys(depois.campos as object).join(", ") })
            return { titulo: "Dados alterados", alteracoes }
        }
        return null
    }
    const contato = String(depois.nome ?? antes.nome ?? "")
    if (log.acao === "CRIAR") return { titulo: `Contato adicionado: ${contato}`, alteracoes: [] }
    if (log.acao === "EXCLUIR") return { titulo: `Contato excluído: ${contato}`, alteracoes: [] }
    if (log.acao !== "ATUALIZAR") return null
    if (depois.arquivadoEm) return { titulo: "Contato arquivado", alteracoes: [] }
    if ("arquivadoEm" in depois) return { titulo: `Contato restaurado: ${contato}`, alteracoes: [] }
    return { titulo: "Contato alterado", alteracoes: changes(antes, depois, names) }
}

/**
 * "Histórico de alterações" do cliente: as trocas de filial (permanentes, `filialHistorico`, com o motivo)
 * e o que a `audit_logs` ainda guarda do cliente e dos contatos — cadastro, dados, opt-out e contatos —, do
 * mais recente ao mais antigo. Mesmo escopo da ficha (fora dele, 404).
 */
export async function getClientHistory(ctx: CompanyContext, clientId: string): Promise<ClientHistoryEntryDto[]> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const contactIds = (await Contact.find({ companyId: ctx.companyId, clientId: client._id }).select("_id").lean()).map((contact) => String(contact._id))
    // ponytail: as últimas 50, sem paginação; se o histórico crescer muito, paginar por data.
    const logs = (await AuditLog.find({
        companyId: new Types.ObjectId(ctx.companyId),
        $or: [
            // A troca de filial (MOVER) vem do histórico permanente do cliente.
            { entidade: "Cliente", entidadeId: clientId, acao: { $ne: "MOVER" } },
            ...(contactIds.length ? [{ entidade: "Contato", entidadeId: { $in: contactIds } }] : []),
        ],
    })
        .sort({ timestamp: -1 })
        .limit(CLIENT_HISTORY_LIMIT)
        .lean()) as (IAuditLog & { _id: Types.ObjectId })[]
    const trocas = client.filialHistorico ?? []

    const [branches, users] = await Promise.all([
        Branch.find({ companyId: ctx.companyId }).select("_id nome").lean(),
        userDisplayNames([...logs.flatMap((log) => [log.userId, log.dadosAnteriores?.vendedorId, log.dadosNovos?.vendedorId]), ...trocas.map((troca) => troca.porId)].filter(Boolean) as string[]),
    ])
    const names: Names = { branches: new Map(branches.map((branch) => [String(branch._id), branch.nome])), users }

    const fromLogs = logs.flatMap((log): ClientHistoryEntryDto[] => {
        const described = describeAuditEntry(log, names)
        return described ? [{ id: String(log._id), em: new Date(log.timestamp).toISOString(), por: names.users.get(log.userId) ?? null, motivo: null, ...described }] : []
    })
    const fromBranch = trocas.map((troca, index): ClientHistoryEntryDto => ({
        id: `filial-${index}`,
        em: new Date(troca.em).toISOString(),
        por: names.users.get(String(troca.porId)) ?? null,
        titulo: "Filial alterada",
        alteracoes: [{ campo: "Filial", de: show("filialId", troca.de, names), para: show("filialId", troca.para, names) }],
        motivo: troca.motivo,
    }))
    return [...fromBranch, ...fromLogs].sort((a, b) => b.em.localeCompare(a.em)).slice(0, CLIENT_HISTORY_LIMIT)
}
