import { Contact } from "@/lib/db/models/Contact"
import { phoneDigits } from "@/lib/text/search"
import { searchRegex } from "../utils/search"

/** Máximo de clientes encontrados pelo telefone numa busca (o mesmo teto da busca de conversas). */
const MAX_PHONE_MATCHES = 500

/**
 * Filtro da busca nas listas de clientes (Clientes, Carteira e Bolsão): razão social, fantasia,
 * documento e cidade (`busca`) e, quando o termo é um telefone, o celular ou fixo de qualquer
 * contato ativo do cliente (issue #129, mesmo critério do funil). Só restringe: o escopo do
 * usuário continua no filtro de quem chama. `null` sem termo.
 */
export async function clientSearchFilter(companyId: string, busca: string | undefined): Promise<Record<string, unknown> | null> {
    const regex = busca ? searchRegex(busca) : null
    if (!regex) return null
    const digits = phoneDigits(busca)
    if (!digits) return { busca: regex }
    const contacts = await Contact.find({
        companyId,
        clientId: { $ne: null },
        arquivadoEm: null,
        $or: [{ celular: { $regex: digits } }, { telefone: { $regex: digits } }],
    })
        .select("clientId")
        .limit(MAX_PHONE_MATCHES)
        .lean()
    if (!contacts.length) return { busca: regex }
    return { $or: [{ busca: regex }, { _id: { $in: contacts.map((contact) => contact.clientId) } }] }
}
