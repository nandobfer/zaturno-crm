import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AppointmentType, type IAppointmentType } from "@/lib/db/models/AppointmentType"
import { recordAudit } from "@/lib/audit/record"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import type { ColorToken } from "@/lib/constants/color-palette"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { APPOINTMENT_TYPES_EVENT, appointmentTypeKey, FIXED_APPOINTMENT_TYPE_DEFS, FIXED_APPOINTMENT_TYPE_KEYS, FIXED_APPOINTMENT_TYPES, isFixedAppointmentType } from "../constants"
import type { AppointmentTypeData, AppointmentTypeUpdateData } from "../schemas"
import type { AppointmentTypeDto } from "../types"
import { getVisitSettings } from "@/features/visits/services/visit-settings-service"

/**
 * Tipos de compromisso (Configurações › Carteira, issue #89). Visita, Reunião e Ligação são fixos
 * (não editáveis; Visita só com Visitas ligado na empresa, issue #51). A empresa cria os outros com
 * nome, cor e ativo; desativado não aparece em compromissos novos e os antigos continuam com ele.
 */

const notFound = () => new DomainError(404, "Tipo de compromisso não encontrado")
const duplicate = () => fieldDomainError(409, "Já existe um tipo de compromisso com este nome.", "APPOINTMENT_TYPE_DUPLICATE", "nome")

/** Fixos; Visita fica inativa (fora dos compromissos novos) com Visitas desligado na empresa. */
export const fixedTypeDtos = (visitasAtivo = true): AppointmentTypeDto[] =>
    FIXED_APPOINTMENT_TYPES.map((id) => {
        const def = FIXED_APPOINTMENT_TYPE_DEFS[id]
        const ativo = id === "visita" ? visitasAtivo : true
        return { id, nome: def.nome, cor: def.cor, ativo, fixo: true, emDesenvolvimento: def.emDesenvolvimento, dependencia: ativo ? null : (def.dependencia ?? null) }
    })

const toDto = (item: IAppointmentType): AppointmentTypeDto => ({
    id: String(item._id),
    nome: item.nome,
    cor: item.cor,
    ativo: item.ativo !== false,
    fixo: false,
    emDesenvolvimento: false,
    dependencia: null,
})

/** Fixos + os da empresa (na ordem de criação). */
export async function listAppointmentTypes(ctx: CompanyContext): Promise<AppointmentTypeDto[]> {
    await dbConnect()
    const [items, visits] = await Promise.all([AppointmentType.find({ companyId: ctx.companyId }).sort({ ordem: 1, createdAt: 1 }).lean() as Promise<IAppointmentType[]>, getVisitSettings(ctx.companyId)])
    return [...fixedTypeDtos(visits.ativo), ...items.map(toDto)]
}

/** Tipos por chave (fixa ou id), para exibir compromissos — inclui os desativados. */
export async function appointmentTypeMap(companyId: string): Promise<Map<string, AppointmentTypeDto>> {
    await dbConnect()
    const items = (await AppointmentType.find({ companyId }).lean()) as IAppointmentType[]
    return new Map([...fixedTypeDtos(), ...items.map(toDto)].map((item) => [item.id, item]))
}

/** Tipo aceito num compromisso novo (ou trocado): ativo e utilizável. */
export async function assertUsableType(companyId: string, tipo: string): Promise<AppointmentTypeDto> {
    if (isFixedAppointmentType(tipo)) {
        const dto = fixedTypeDtos().find((item) => item.id === tipo)!
        if (tipo === "visita" && !(await getVisitSettings(companyId)).ativo) throw fieldDomainError(422, "Visitas está desligado nesta empresa. Ligue em Configurações › Carteira › Visitas.", "VISITS_DISABLED", "tipo")
        if (dto.emDesenvolvimento) throw fieldDomainError(422, `${dto.nome} está em desenvolvimento e ainda não pode ser usada.`, "APPOINTMENT_TYPE_IN_DEVELOPMENT", "tipo")
        return dto
    }
    if (!Types.ObjectId.isValid(tipo)) throw fieldDomainError(400, "Escolha o tipo", "INVALID_APPOINTMENT_TYPE", "tipo")
    await dbConnect()
    const item = (await AppointmentType.findOne({ _id: tipo, companyId }).lean()) as IAppointmentType | null
    if (!item) throw fieldDomainError(400, "Escolha o tipo", "INVALID_APPOINTMENT_TYPE", "tipo")
    if (item.ativo === false) throw fieldDomainError(422, "Este tipo de compromisso está desativado.", "APPOINTMENT_TYPE_INACTIVE", "tipo")
    return toDto(item)
}

async function notify(ctx: CompanyContext, appointmentTypeId: string) {
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: APPOINTMENT_TYPES_EVENT, payload: { appointmentTypeId } })
}

function assertNotReserved(nome: string) {
    if (FIXED_APPOINTMENT_TYPE_KEYS.has(appointmentTypeKey(nome))) throw fieldDomainError(409, "Este nome é de um tipo fixo.", "APPOINTMENT_TYPE_RESERVED", "nome")
}

export async function createAppointmentType(ctx: CompanyContext, input: AppointmentTypeData): Promise<AppointmentTypeDto> {
    await dbConnect()
    assertNotReserved(input.nome)
    const chave = appointmentTypeKey(input.nome)
    if (await AppointmentType.exists({ companyId: ctx.companyId, chave })) throw duplicate()
    const last = await AppointmentType.findOne({ companyId: ctx.companyId }).sort({ ordem: -1 }).select("ordem").lean()
    const item = new AppointmentType({ companyId: ctx.companyId, nome: input.nome, chave, cor: input.cor as ColorToken, ativo: input.ativo, ordem: (last?.ordem ?? 0) + 1 })
    item.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await item.save()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "TipoCompromisso", entidadeId: String(item._id), acao: "CRIAR", depois: { nome: item.nome, cor: item.cor, ativo: item.ativo } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ appointmentTypeId: String(item._id) }, "[agenda] Tipo de compromisso criado")
    await notify(ctx, String(item._id))
    return toDto(item.toObject() as IAppointmentType)
}

export async function updateAppointmentType(ctx: CompanyContext, id: string, input: AppointmentTypeUpdateData): Promise<AppointmentTypeDto> {
    if (isFixedAppointmentType(id)) throw new DomainError(422, "Os tipos fixos não podem ser editados.", "APPOINTMENT_TYPE_FIXED")
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const current = (await AppointmentType.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IAppointmentType | null
    if (!current) throw notFound()
    const $set: Record<string, unknown> = {}
    if (input.nome !== undefined && input.nome !== current.nome) {
        assertNotReserved(input.nome)
        const chave = appointmentTypeKey(input.nome)
        if (await AppointmentType.exists({ companyId: ctx.companyId, chave, _id: { $ne: current._id } })) throw duplicate()
        Object.assign($set, { nome: input.nome, chave })
    }
    if (input.cor !== undefined && input.cor !== current.cor) $set.cor = input.cor
    if (input.ativo !== undefined && input.ativo !== current.ativo) $set.ativo = input.ativo
    if (!Object.keys($set).length) return toDto(current)
    let updated: IAppointmentType | null
    try {
        updated = (await AppointmentType.findOneAndUpdate({ _id: current._id, companyId: ctx.companyId }, { $set, _auditContext: createAuditContext(ctx.auth.authId) }, { returnDocument: "after" }).lean()) as IAppointmentType | null
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw duplicate()
        throw error
    }
    if (!updated) throw notFound()
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "TipoCompromisso",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { nome: current.nome, cor: current.cor, ativo: current.ativo },
        depois: { nome: updated.nome, cor: updated.cor, ativo: updated.ativo },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ appointmentTypeId: id, campos: Object.keys($set) }, "[agenda] Tipo de compromisso alterado")
    await notify(ctx, id)
    return toDto(updated)
}
