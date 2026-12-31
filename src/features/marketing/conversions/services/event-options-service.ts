import { Types } from "mongoose"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import type { CompanyContext } from "@/lib/auth/context"
import { listAppointmentTypes } from "@/features/agenda/services/appointment-type-service"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { assertCanReadSettings } from "../../services/access"
import { REFERENCE_OF, type ConversionFact, type ReferenceKind } from "../constants"
import type { EventOptionsDto } from "../types"
import { formReference, siteReference } from "../utils/form-reference"

/** Colunas e tipos de compromisso da empresa, com o motivo de uma opção não poder ser usada agora. */

const OUTCOME_REASONS = {
    venda: "A venda tem acontecimento próprio: use “Venda com cotação aceita”.",
    perdido: "Perda não é um avanço comercial.",
    opt_out: "Descadastro não é um avanço comercial.",
} as const

/** O site inteiro ou um formulário dele. */
async function loadFormOptions(companyId: string): Promise<EventOptionsDto["formulario"]> {
    const company = new Types.ObjectId(companyId)
    const sites = (await MarketingSite.find({ companyId: company }, "nome").sort({ nome: 1, _id: 1 }).lean()) as Array<Pick<IMarketingSite, "_id" | "nome">>
    if (sites.length === 0) return []
    const forms = (await MarketingForm.find({ companyId: company }, "nome siteId").sort({ nome: 1, _id: 1 }).lean()) as Array<Pick<IMarketingForm, "_id" | "nome" | "siteId">>
    return sites.flatMap((site) => [
        { id: siteReference(site._id), nome: `${site.nome} — todos os formulários`, disponivel: true, motivo: null },
        ...forms.filter((form) => String(form.siteId) === String(site._id)).map((form) => ({ id: formReference(form._id), nome: `${site.nome} — ${form.nome}`, disponivel: true, motivo: null })),
    ])
}

export async function loadEventOptions(ctx: CompanyContext): Promise<EventOptionsDto> {
    const [board, types, formulario] = await Promise.all([getFunnelBoard(ctx.companyId), listAppointmentTypes(ctx), loadFormOptions(ctx.companyId)])
    return {
        formulario,
        coluna: board.colunas.map(({ key, nome, tipo }) => ({ id: key, nome, disponivel: tipo === "andamento", motivo: tipo === "andamento" ? null : OUTCOME_REASONS[tipo] })),
        tipo_compromisso: types.map((type) => {
            const motivo = type.emDesenvolvimento ? "Este tipo ainda está em desenvolvimento." : type.ativo ? null : (type.dependencia ?? "Este tipo está desativado em Configurações › Carteira.")
            return { id: type.id, nome: type.nome, disponivel: !motivo, motivo }
        }),
    }
}

export async function getEventOptions(ctx: CompanyContext): Promise<EventOptionsDto> {
    assertCanReadSettings(ctx)
    return loadEventOptions(ctx)
}

const MISSING: Record<ReferenceKind, string> = {
    formulario: "O site ou formulário escolhido não existe mais. Escolha outro.",
    coluna: "A coluna escolhida não existe mais. Escolha outra.",
    tipo_compromisso: "O tipo de compromisso escolhido não existe mais. Escolha outro.",
}

/** Nome atual da referência e o que a impede de funcionar. Nunca troca uma ausente por outra de nome parecido. */
export function resolveReference(options: EventOptionsDto, acontecimento: ConversionFact, referencia: string | null): { nome: string | null; problema: string | null } {
    const kind = REFERENCE_OF[acontecimento]
    if (!kind) return { nome: null, problema: null }
    const found = options[kind].find((option) => option.id === referencia)
    return found ? { nome: found.nome, problema: found.motivo } : { nome: null, problema: MISSING[kind] }
}
