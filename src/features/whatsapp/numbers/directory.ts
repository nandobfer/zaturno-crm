import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DomainError } from "@/lib/auth/company-route"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppWebInstance, type IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { WHATSAPP_NOT_CONFIGURED, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NUMBER_INACTIVE, WHATSAPP_NUMBER_INACTIVE_MESSAGE } from "../constants"
import { connectionStateOf, instanceTitle, WHATSAPP_WEB_DISCONNECTED, WHATSAPP_WEB_DISCONNECTED_MESSAGE } from "../evolution/constants"
import type { WhatsAppChannel, WhatsAppWebConnectionLabel } from "./channel"
import { numberTitle } from "./title"
import type { WhatsAppNumberOptionDto } from "./types"
import { WHATSAPP_NUMBER_REQUIRED } from "./credentials"

/**
 * Diretório dos números de envio da empresa (ZC-47): o ponto ÚNICO por onde passa um `whatsappNumberId`. O id é de um
 * número da Meta (`whatsapp_numbers`) ou de uma instância de WhatsApp Web (`whatsapp_web_instances`); um `ObjectId` não
 * se repete entre coleções, então o id aponta para um só registro. Sempre filtrado pela empresa.
 */

export type SendingNumber =
    | { canal: "meta"; id: string; companyId: string; ativo: boolean; removido: false; titulo: string; number: IWhatsAppNumber }
    | { canal: "web"; id: string; companyId: string; ativo: boolean; removido: boolean; conectada: boolean; titulo: string; instance: IWhatsAppWebInstance }

const valid = (...ids: Array<string | null | undefined>) => ids.every((id) => Boolean(id) && Types.ObjectId.isValid(id!))

export function webConnectionOf(instance: Pick<IWhatsAppWebInstance, "state">): WhatsAppWebConnectionLabel {
    const state = connectionStateOf(instance.state)
    return state === "connected" ? "conectada" : state === "waiting" ? "aguardando" : "desconectada"
}

export function webSendingNumber(instance: IWhatsAppWebInstance): SendingNumber {
    return {
        canal: "web",
        id: String(instance._id),
        companyId: String(instance.companyId),
        ativo: instance.ativo !== false && !instance.removidaEm,
        removido: Boolean(instance.removidaEm),
        conectada: connectionStateOf(instance.state) === "connected",
        titulo: instanceTitle(instance),
        instance,
    }
}

/** Instância de WhatsApp Web da empresa pelo id (removida só com `includeRemoved`). */
export async function findWebInstanceDoc(companyId: string, instanceId: string | null | undefined, options: { includeRemoved?: boolean } = {}): Promise<IWhatsAppWebInstance | null> {
    if (!valid(companyId, instanceId)) return null
    await dbConnect()
    return (await WhatsAppWebInstance.findOne({
        _id: new Types.ObjectId(instanceId!),
        companyId: new Types.ObjectId(companyId),
        ...(options.includeRemoved ? {} : { removidaEm: null }),
    }).lean()) as IWhatsAppWebInstance | null
}

/** Número de envio da empresa (Meta ou WhatsApp Web) pelo id; `null` se não existe ou é de outra empresa. */
export async function findSendingNumber(companyId: string, numberId: string | null | undefined, options: { includeRemoved?: boolean } = {}): Promise<SendingNumber | null> {
    if (!valid(companyId, numberId)) return null
    await dbConnect()
    const meta = (await WhatsAppNumber.findOne({ _id: new Types.ObjectId(numberId!), companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppNumber | null
    if (meta) return { canal: "meta", id: String(meta._id), companyId, ativo: meta.ativo !== false, removido: false, titulo: numberTitle(meta), number: meta }
    const instance = await findWebInstanceDoc(companyId, numberId, options)
    return instance ? webSendingNumber(instance) : null
}

/** Canal de um id de número (para as regras de janela e template); `null` sem número. */
export async function channelOfNumber(companyId: string, numberId: string | null | undefined): Promise<WhatsAppChannel | null> {
    return (await findSendingNumber(companyId, numberId, { includeRemoved: true }))?.canal ?? null
}

export type SendingResolution =
    | { ok: true; number: SendingNumber }
    | { ok: false; reason: "not_found" | "inactive" | "disconnected" | "channel" | "required" | "not_configured" }

/**
 * Número informado (da empresa, ativo e, no WhatsApp Web, conectado) e do canal aceito. Sem número informado vale o
 * único utilizável da empresa; com mais de um, `required`.
 */
export async function resolveSendingNumber(companyId: string, numberId: string | null | undefined, options: { canais?: readonly WhatsAppChannel[] } = {}): Promise<SendingResolution> {
    const canais = options.canais ?? ["meta", "web"]
    if (numberId) {
        const number = await findSendingNumber(companyId, numberId)
        if (!number) return { ok: false, reason: "not_found" }
        if (!canais.includes(number.canal)) return { ok: false, reason: "channel" }
        if (!number.ativo) return { ok: false, reason: "inactive" }
        if (number.canal === "web" && !number.conectada) return { ok: false, reason: "disconnected" }
        return { ok: true, number }
    }
    const usable = (await listSendingNumbers(companyId, { canais })).filter((item) => item.ativo && (item.canal !== "web" || item.conectada))
    if (usable.length === 0) return { ok: false, reason: "not_configured" }
    if (usable.length > 1) return { ok: false, reason: "required" }
    return { ok: true, number: usable[0]! }
}

/** `resolveSendingNumber` que lança o erro de domínio de cada motivo (telas e rotas). */
export async function requireSendingNumber(companyId: string, numberId: string | null | undefined, options: { canais?: readonly WhatsAppChannel[] } = {}): Promise<SendingNumber> {
    const resolution = await resolveSendingNumber(companyId, numberId, options)
    if (resolution.ok) return resolution.number
    if (resolution.reason === "not_found") throw new DomainError(404, "Número de WhatsApp não encontrado", "NUMBER_NOT_FOUND")
    if (resolution.reason === "channel") {
        const onlyWeb = options.canais?.length === 1 && options.canais[0] === "web"
        throw onlyWeb
            ? new DomainError(422, "Escolha uma instância de WhatsApp Web.", "WHATSAPP_WEB_NUMBER_REQUIRED")
            : new DomainError(422, "Este envio só aceita números da Meta API.", "META_NUMBER_REQUIRED")
    }
    if (resolution.reason === "inactive") throw new DomainError(409, WHATSAPP_NUMBER_INACTIVE_MESSAGE, WHATSAPP_NUMBER_INACTIVE)
    if (resolution.reason === "disconnected") throw new DomainError(409, WHATSAPP_WEB_DISCONNECTED_MESSAGE, WHATSAPP_WEB_DISCONNECTED)
    if (resolution.reason === "required") throw new DomainError(422, "Escolha o número de WhatsApp.", WHATSAPP_NUMBER_REQUIRED)
    throw new DomainError(409, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_NOT_CONFIGURED)
}

/** Números de envio da empresa (Meta e/ou WhatsApp Web, sem os removidos), Meta primeiro, do mais antigo ao mais novo. */
export async function listSendingNumbers(companyId: string, options: { canais?: readonly WhatsAppChannel[] } = {}): Promise<SendingNumber[]> {
    if (!Types.ObjectId.isValid(companyId)) return []
    const canais = options.canais ?? ["meta", "web"]
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const [metas, instances] = await Promise.all([
        canais.includes("meta") ? (WhatsAppNumber.find({ companyId: id }).sort({ createdAt: 1 }).lean() as Promise<IWhatsAppNumber[]>) : Promise.resolve([] as IWhatsAppNumber[]),
        canais.includes("web") ? (WhatsAppWebInstance.find({ companyId: id, removidaEm: null }).sort({ createdAt: 1 }).lean() as Promise<IWhatsAppWebInstance[]>) : Promise.resolve([] as IWhatsAppWebInstance[]),
    ])
    return [
        ...metas.map((number): SendingNumber => ({ canal: "meta", id: String(number._id), companyId, ativo: number.ativo !== false, removido: false, titulo: numberTitle(number), number })),
        ...instances.map(webSendingNumber),
    ]
}

export function toSendingOption(item: SendingNumber): WhatsAppNumberOptionDto {
    if (item.canal === "meta") {
        const doc = item.number
        return {
            id: item.id,
            titulo: item.titulo,
            verifiedName: doc.verifiedName,
            displayPhoneNumber: doc.displayPhoneNumber,
            wabaId: doc.wabaId,
            situacao: doc.situacao,
            ativo: item.ativo,
            canal: "meta",
            conexao: null,
            selecionavel: item.ativo,
        }
    }
    const conexao = webConnectionOf(item.instance)
    return {
        id: item.id,
        titulo: item.titulo,
        verifiedName: item.instance.profileName ?? null,
        displayPhoneNumber: item.instance.numero ? `+${item.instance.numero}` : null,
        wabaId: null,
        situacao: "conectada",
        ativo: item.ativo,
        canal: "web",
        conexao,
        selecionavel: item.ativo && conexao === "conectada",
    }
}

/**
 * Opções dos seletores de número de envio: ativos por padrão (instância desconectada aparece, mas não pode ser
 * escolhida); `includeInactive` inclui os desativados (filtro do Atendimento, rótulo da campanha). Ativos primeiro.
 */
export async function listSendingOptions(companyId: string, options: { canais?: readonly WhatsAppChannel[]; includeInactive?: boolean } = {}): Promise<WhatsAppNumberOptionDto[]> {
    const items = (await listSendingNumbers(companyId, options)).filter((item) => options.includeInactive || item.ativo)
    const order = (item: SendingNumber) => Number(!item.ativo)
    return [...items].sort((a, b) => order(a) - order(b)).map(toSendingOption)
}
