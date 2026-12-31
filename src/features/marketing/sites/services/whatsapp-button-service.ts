import { Types } from "mongoose"
import { MarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWhatsAppButton, type IMarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { assertCanConfigureMarketing } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { SAMPLE_REFERENCE } from "../constants"
import type { ButtonCreateData, ButtonTestData, ButtonUpdateData } from "../schemas"
import type { ButtonTestDto, MarketingSiteDto } from "../types"
import { composeMessage, whatsappLink } from "../utils/whatsapp-link"
import { editConflict, findSite } from "./site-access"
import { getSite } from "./site-query"
import { assertPlanForActivation } from "./site-service"
import { findDestination, type WhatsAppDestination } from "./whatsapp-destination"

/** Botões de WhatsApp dos sites (ZC-97). Nascem pausados; pausar é sempre possível. */
type ButtonConfig = Pick<IMarketingWhatsAppButton, "nome" | "seletor" | "mensagem" | "ativo"> & { whatsappNumberId: string }

const configOf = (button: IMarketingWhatsAppButton): ButtonConfig => ({ nome: button.nome, seletor: button.seletor, whatsappNumberId: String(button.whatsappNumberId), mensagem: button.mensagem, ativo: button.ativo })
const toStored = ({ whatsappNumberId, ...config }: ButtonConfig) => ({ ...config, whatsappNumberId: new Types.ObjectId(whatsappNumberId) })

async function findButton(ctx: CompanyContext, siteId: string, buttonId: string): Promise<IMarketingWhatsAppButton> {
    const site = await findSite(ctx, siteId)
    const button = Types.ObjectId.isValid(buttonId) ? ((await MarketingWhatsAppButton.findOne({ _id: buttonId, companyId: ctx.companyId, siteId: site._id }).lean()) as IMarketingWhatsAppButton | null) : null
    if (!button) throw new DomainError(404, "Botão não encontrado")
    return button
}

async function destinationOf(ctx: CompanyContext, numberId: string): Promise<WhatsAppDestination> {
    const destination = await findDestination(ctx.companyId, numberId)
    if (!destination) throw fieldDomainError(422, "Escolha um número de WhatsApp desta empresa", "MARKETING_BUTTON_NUMBER", "whatsappNumberId")
    return destination
}

const audit = (ctx: CompanyContext, buttonId: string, acao: "CRIAR" | "ATUALIZAR", antes: Record<string, unknown> | undefined, depois: Record<string, unknown>) =>
    recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingBotaoWhatsApp", entidadeId: buttonId, acao, antes, depois })

export async function createButton(ctx: CompanyContext, siteId: string, { identificador, ...input }: ButtonCreateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const site = await findSite(ctx, siteId)
    await destinationOf(ctx, input.whatsappNumberId)
    const config: ButtonConfig = { ...input, ativo: false }
    const _id = new Types.ObjectId()
    try {
        await MarketingWhatsAppButton.create({ _id, companyId: site.companyId, siteId: site._id, identificador, ...toStored(config), configuradoEm: now, versao: 1, createdBy: ctx.auth.userId, createdAt: now, updatedBy: ctx.auth.userId, updatedAt: now })
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw fieldDomainError(409, "Já existe um botão com este identificador no site", "MARKETING_BUTTON_DUPLICATED", "identificador")
        throw error
    }
    await audit(ctx, String(_id), "CRIAR", undefined, { siteId, identificador, ...config })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}

export async function updateButton(ctx: CompanyContext, siteId: string, buttonId: string, { versao, ...changes }: ButtonUpdateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const button = await findButton(ctx, siteId, buttonId)
    if (button.versao !== versao) throw editConflict()
    const before = configOf(button)
    const next: ButtonConfig = { ...before, ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) }
    const activating = next.ativo && !before.ativo
    const moved = next.whatsappNumberId !== before.whatsappNumberId
    if (activating) await assertPlanForActivation(ctx.companyId)
    if (activating || moved) {
        const destination = await destinationOf(ctx, next.whatsappNumberId)
        if (next.ativo && destination.situacao !== "disponivel") throw fieldDomainError(422, destination.motivo!, "MARKETING_BUTTON_DESTINATION", "whatsappNumberId")
    }
    // Outro elemento, ou de volta ao ar: a detecção anterior não prova mais nada.
    const searching = activating || next.seletor !== before.seletor
    const saved = await MarketingWhatsAppButton.updateOne(
        { _id: button._id, companyId: ctx.companyId, versao },
        { $set: { ...toStored(next), ...(searching ? { detectadoEm: null, configuradoEm: now } : {}), updatedBy: ctx.auth.userId, updatedAt: now }, $inc: { versao: 1 } },
    )
    if (saved.matchedCount === 0) throw editConflict()
    await MarketingSite.updateOne({ _id: button.siteId, companyId: ctx.companyId, "problema.categoria": "whatsapp_outro_numero" }, { $set: { problema: null } })
    await audit(ctx, buttonId, "ATUALIZAR", { ...before }, { ...next })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}

/** Teste local: monta a mensagem e o link com uma referência de exemplo, que nunca foi emitida. Nada é gravado nem enviado. */
export async function testButton(ctx: CompanyContext, siteId: string, buttonId: string, { texto }: ButtonTestData): Promise<ButtonTestDto> {
    await assertCanConfigureMarketing(ctx)
    const [site, button] = [await findSite(ctx, siteId), await findButton(ctx, siteId, buttonId)]
    const destination = await findDestination(ctx.companyId, String(button.whatsappNumberId))
    const verificacoes = [
        { ok: site.ativo, texto: site.ativo ? "O site está recebendo" : "O site está pausado" },
        { ok: button.ativo, texto: button.ativo ? "O botão está ativo" : "O botão está pausado" },
        { ok: destination?.situacao === "disponivel", texto: destination?.motivo ?? (destination ? "Número de destino disponível" : "O número não existe mais. Escolha outro.") },
        { ok: Boolean(button.detectadoEm), texto: button.detectadoEm ? "O script já encontrou o botão no site" : "O script ainda não encontrou o botão no site" },
    ]
    const mensagem = composeMessage(texto?.trim() || button.mensagem, SAMPLE_REFERENCE)
    return { aprovado: verificacoes.every((item) => item.ok), mensagem, link: destination?.telefone ? whatsappLink(destination.telefone, mensagem) : null, verificacoes }
}
