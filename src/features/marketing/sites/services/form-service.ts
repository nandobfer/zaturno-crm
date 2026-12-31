import { Types } from "mongoose"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { assertCanConfigureMarketing } from "../../services/access"
import { publishMarketingUpdated } from "../../services/events"
import { FORM_FIELD_LABELS, FORM_FIELDS, PENDING_LABELS } from "../constants"
import { formRuleIssue, type FormCreateData, type FormUpdateData, type SubmissionFields } from "../schemas"
import type { FormTestDto, MarketingSiteDto } from "../types"
import { phoneOf } from "./contact-resolution"
import { destinationIssue, loadDestinations } from "./form-destination"
import { editConflict, findForm, findSite } from "./site-access"
import { getSite } from "./site-query"
import { assertPlanForActivation } from "./site-service"

/** Formulários dos sites (ZC-94). Nascem pausados; a filial e a coluna são conferidas na gravação e de novo em cada envio. */
type FormConfig = Pick<IMarketingForm, "nome" | "seletor" | "confirmacao" | "confirmacaoValor" | "mapeamento" | "etapa" | "ativo"> & { filialId: string | null }

const configOf = (form: IMarketingForm): FormConfig => ({
    nome: form.nome,
    seletor: form.seletor,
    confirmacao: form.confirmacao,
    confirmacaoValor: form.confirmacaoValor,
    mapeamento: form.mapeamento,
    filialId: form.filialId ? String(form.filialId) : null,
    etapa: form.etapa,
    ativo: form.ativo,
})

async function assertValid(companyId: string, form: FormConfig): Promise<void> {
    const rule = formRuleIssue(form)
    if (rule) throw fieldDomainError(422, rule.message, "MARKETING_FORM_INVALID", rule.path)
    const issue = destinationIssue(await loadDestinations(companyId), form)
    if (issue) throw fieldDomainError(422, issue.texto, "MARKETING_FORM_DESTINATION", issue.campo)
}

const toStored = ({ filialId, ...form }: FormConfig) => ({ ...form, filialId: filialId ? new Types.ObjectId(filialId) : null })

export async function createForm(ctx: CompanyContext, siteId: string, { identificador, ...input }: FormCreateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const site = await findSite(ctx, siteId)
    const config = { ...input, ativo: false }
    await assertValid(ctx.companyId, config)
    const _id = new Types.ObjectId()
    try {
        await MarketingForm.create({ _id, companyId: site.companyId, siteId: site._id, identificador, ...toStored(config), versao: 1, createdBy: ctx.auth.userId, createdAt: now, updatedBy: ctx.auth.userId, updatedAt: now })
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw fieldDomainError(409, "Já existe um formulário com este identificador no site", "MARKETING_FORM_DUPLICATED", "identificador")
        throw error
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingFormulario", entidadeId: String(_id), acao: "CRIAR", depois: { siteId, identificador, ...config } })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}

export async function updateForm(ctx: CompanyContext, siteId: string, formId: string, { versao, ...changes }: FormUpdateData, now = new Date()): Promise<MarketingSiteDto> {
    await assertCanConfigureMarketing(ctx)
    const form = await findForm(ctx, siteId, formId)
    if (form.versao !== versao) throw editConflict()
    const before = configOf(form)
    const next: FormConfig = { ...before, ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) }
    if (next.ativo && !before.ativo) await assertPlanForActivation(ctx.companyId)
    // Só pausar é sempre possível, mesmo com o destino quebrado.
    const onlyPausing = changes.ativo === false && Object.values(changes).filter((value) => value !== undefined).length === 1
    if (!onlyPausing) await assertValid(ctx.companyId, next)
    const saved = await MarketingForm.updateOne({ _id: form._id, companyId: ctx.companyId, versao }, { $set: { ...toStored(next), updatedBy: ctx.auth.userId, updatedAt: now }, $inc: { versao: 1 } })
    if (saved.matchedCount === 0) throw editConflict()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingFormulario", entidadeId: formId, acao: "ATUALIZAR", antes: { ...before }, depois: { ...next } })
    await publishMarketingUpdated(ctx.companyId)
    return getSite(ctx, siteId)
}

/** Teste local com dados fictícios: não grava, não consulta contatos e não muda a situação do site. */
export async function testForm(ctx: CompanyContext, siteId: string, formId: string, campos: SubmissionFields): Promise<FormTestDto> {
    await assertCanConfigureMarketing(ctx)
    const [site, form] = [await findSite(ctx, siteId), await findForm(ctx, siteId, formId)]
    const issue = destinationIssue(await loadDestinations(ctx.companyId), form)
    const phone = phoneOf(campos)
    const unmapped = form.confirmacao === "api" ? [] : FORM_FIELDS.filter((field) => campos[field] && !form.mapeamento[field])
    const verificacoes = [
        { ok: site.ativo, texto: site.ativo ? "O site está recebendo" : "O site está pausado" },
        { ok: form.ativo, texto: form.ativo ? "O formulário está ativo" : "O formulário está pausado" },
        { ok: !issue, texto: issue?.texto ?? "Filial e coluna do funil disponíveis" },
        { ok: unmapped.length === 0, texto: unmapped.length ? `Sem mapeamento: ${unmapped.map((field) => FORM_FIELD_LABELS[field]).join(", ")}` : "Campos preenchidos estão mapeados" },
        { ok: "celular" in phone, texto: "celular" in phone ? "Celular válido para identificar o contato" : `${PENDING_LABELS[phone.motivo].titulo}: ficaria em Recebimentos com pendência` },
    ]
    const aprovado = verificacoes.every((item) => item.ok)
    return { aprovado, resultado: aprovado ? "Um envio assim criaria ou reaproveitaria uma oportunidade." : "Um envio assim não chegaria ao funil. Corrija os itens abaixo.", verificacoes }
}
