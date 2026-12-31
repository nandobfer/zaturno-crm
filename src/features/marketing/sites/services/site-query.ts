import type { Types } from "mongoose"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWhatsAppButton, type IMarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import { MarketingSubmission } from "@/lib/db/models/MarketingSubmission"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { creatableColumns } from "@/features/funnel/board"
import { assertCanReadSettings } from "../../services/access"
import { currentText, isCollectionEnabled, loadMarketingSettings, marketingPlanAvailability } from "../../services/settings-service"
import { SCRIPT_PATH, SITE_PROBLEM_LABELS } from "../constants"
import type { MarketingFormDto, MarketingSiteDto, MarketingSitesDto, SiteOptionsDto } from "../types"
import { openProblem, siteStatus } from "../utils/status"
import { destinationIssue, loadDestinations, stageName, type Destinations } from "./form-destination"
import { siteScopeFilter } from "./site-access"
import { loadDestinationsOf, toDestination, type WhatsAppDestination } from "./whatsapp-destination"
import { buttonDto } from "./whatsapp-diagnostics"
import { listSendingNumbers } from "@/features/whatsapp/numbers/directory"

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null
const latest = (dates: Array<Date | null>) => dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null)

function formIssue(form: IMarketingForm, destinations: Destinations, now: Date): string | null {
    const reported = openProblem(form.diagnostico, form.ultimaSubmissaoEm, now)
    return destinationIssue(destinations, form)?.texto ?? (reported && `${SITE_PROBLEM_LABELS[reported.categoria].titulo}. ${SITE_PROBLEM_LABELS[reported.categoria].orientacao}`)
}

function formDto(form: IMarketingForm, destinations: Destinations, pendencias: number, now: Date): MarketingFormDto {
    return {
        id: String(form._id),
        nome: form.nome,
        identificador: form.identificador,
        seletor: form.seletor,
        confirmacao: form.confirmacao,
        confirmacaoValor: form.confirmacaoValor,
        mapeamento: form.mapeamento,
        filialId: form.filialId ? String(form.filialId) : null,
        filialNome: destinations.filiais.find((branch) => branch.id === String(form.filialId))?.nome ?? null,
        etapa: form.etapa,
        etapaNome: stageName(destinations.board, form.etapa),
        ativo: form.ativo,
        problema: formIssue(form, destinations, now),
        ultimaSubmissaoEm: iso(form.ultimaSubmissaoEm),
        pendencias,
        versao: form.versao,
    }
}

interface SiteButtons {
    itens: IMarketingWhatsAppButton[]
    destinos: Map<string, WhatsAppDestination>
    totais: boolean
}

/** As contagens dos botões são da empresa inteira: só para quem vê a origem sem recorte de filial ou carteira. */
async function seesButtonTotals(ctx: CompanyContext): Promise<boolean> {
    if (!ctx.can("marketing.view")) return false
    const scope = await ctx.scope("marketing.view")
    if (!scope.allowed) return false
    const { filial, carteira } = scope.dimensions
    return (!filial || filial.kind === "global") && (!carteira || carteira.kind === "global")
}

function siteDto(site: IMarketingSite, forms: IMarketingForm[], destinations: Destinations, pending: Map<string, number>, buttons: SiteButtons, now: Date): MarketingSiteDto {
    const formularios = forms.map((form) => formDto(form, destinations, pending.get(String(form._id)) ?? 0, now))
    const pendencias = formularios.reduce((sum, form) => sum + form.pendencias, 0)
    // Só dos formulários que a pessoa alcança: a data do site inteiro revelaria o movimento de outras filiais.
    const ultimaSubmissaoEm = latest(forms.map((form) => form.ultimaSubmissaoEm))
    const botoes = buttons.itens.map((button) => buttonDto(button, site, buttons.destinos.get(String(button.whatsappNumberId)), buttons.totais))
    const problema = openProblem(site.problema, ultimaSubmissaoEm, now)
    return {
        id: String(site._id),
        nome: site.nome,
        publicId: site.publicId,
        origens: site.origens,
        ativo: site.ativo,
        situacao: siteStatus({ ativo: site.ativo, detectadoEm: site.detectadoEm, ultimaSubmissaoEm, problema, pendencias, formularios, botoes }, now),
        problema: problema ? { categoria: problema.categoria, ...SITE_PROBLEM_LABELS[problema.categoria], em: problema.em.toISOString() } : null,
        ultimaComunicacaoEm: iso(site.detectadoEm && site.ultimaComunicacaoEm),
        ultimaSubmissaoEm: iso(ultimaSubmissaoEm),
        pendencias,
        credencial: site.credencial ? { prefixo: site.credencial.prefixo, criadaEm: site.credencial.criadaEm.toISOString() } : null,
        formularios,
        botoes,
        versao: site.versao,
    }
}

async function loadSites(ctx: CompanyContext, now: Date, siteId?: string): Promise<MarketingSiteDto[]> {
    await dbConnect()
    const scope = await siteScopeFilter(ctx)
    const [sites, forms, counts, destinations, buttons, totais] = await Promise.all([
        MarketingSite.find({ companyId: ctx.companyId, ...(siteId ? { _id: siteId } : {}) }).sort({ createdAt: 1 }).lean() as Promise<IMarketingSite[]>,
        MarketingForm.find({ ...scope, ...(siteId ? { siteId } : {}) }).sort({ createdAt: 1 }).lean() as Promise<IMarketingForm[]>,
        MarketingSubmission.aggregate<{ _id: Types.ObjectId; total: number }>([{ $match: { ...scope, estado: "pendente", dadosVencemEm: { $gt: now } } }, { $group: { _id: "$formId", total: { $sum: 1 } } }]),
        loadDestinations(ctx.companyId),
        MarketingWhatsAppButton.find({ companyId: ctx.companyId, ...(siteId ? { siteId } : {}) }).sort({ createdAt: 1 }).lean() as Promise<IMarketingWhatsAppButton[]>,
        seesButtonTotals(ctx),
    ])
    const destinos = await loadDestinationsOf(ctx.companyId, buttons.map((button) => String(button.whatsappNumberId)))
    const pending = new Map(counts.map((row) => [String(row._id), row.total]))
    return sites.map((site) => siteDto(site, forms.filter((form) => String(form.siteId) === String(site._id)), destinations, pending, { itens: buttons.filter((button) => String(button.siteId) === String(site._id)), destinos, totais }, now))
}

export async function listSites(ctx: CompanyContext, baseUrl: string, now = new Date()): Promise<MarketingSitesDto> {
    assertCanReadSettings(ctx)
    const [sites, settings, plan, coleta] = await Promise.all([loadSites(ctx, now), loadMarketingSettings(ctx.companyId), marketingPlanAvailability(ctx.companyId, now), isCollectionEnabled(ctx.companyId)])
    return {
        sites,
        instalacao: { scriptUrl: `${baseUrl}${SCRIPT_PATH}`, apiUrl: `${baseUrl}/api/entrada/v1/${ctx.company.slug}/marketing/sites` },
        textos: { atribuicao: currentText(settings.textos, "atribuicao")?.versao ?? null, compartilhamento: currentText(settings.textos, "compartilhamento")?.versao ?? null },
        origemIndisponivel: coleta ? null : (plan.reason ?? "O Marketing ou a atribuição está desligado: os formulários continuam chegando, sem a origem publicitária."),
        ativacaoIndisponivel: plan.reason,
    }
}

export async function getSite(ctx: CompanyContext, siteId: string, now = new Date()): Promise<MarketingSiteDto> {
    assertCanReadSettings(ctx)
    const [site] = /^[a-f0-9]{24}$/i.test(siteId) ? await loadSites(ctx, now, siteId) : []
    if (!site) throw new DomainError(404, "Site não encontrado")
    return site
}

export async function getSiteOptions(ctx: CompanyContext): Promise<SiteOptionsDto> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const [{ filiais, board }, numbers] = await Promise.all([loadDestinations(ctx.companyId), listSendingNumbers(ctx.companyId)])
    const scope = await ctx.scope(ctx.can("marketing.view") ? "marketing.view" : "marketing.configure")
    const branch = scope.allowed ? scope.dimensions.filial : undefined
    const reach = branch?.kind === "values" ? new Set(branch.values.map(String)) : null
    return { filiais: reach ? filiais.filter((item) => reach.has(item.id)) : filiais, etapas: creatableColumns(board).map((column) => ({ id: column.key, nome: column.nome })), numeros: numbers.map(toDestination).map(({ id, titulo, canal, telefone, motivo }) => ({ id, titulo, canal, telefone, motivo })) }
}
