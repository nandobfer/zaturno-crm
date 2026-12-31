import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaPage, type IMarketingMetaPage } from "@/lib/db/models/MarketingMetaPage"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { creatableColumns } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { assertCanReadSettings } from "../../services/access"
import { getRetentionPolicy } from "../../services/policy-service"
import { loadMarketingSettings } from "../../services/settings-service"
import { getLeadAdsLoginConfig } from "../config"
import { BLOCKED_STATES, CUSTOM_TARGET_PREFIX, DISTRIBUTION_LABELS, FIXED_TARGETS, FIXED_TARGET_LABELS, PAGE_STATE_LABELS, RECEIPT_REASONS } from "../constants"
import { listPageForms, type MetaFormStructure } from "../graph/api"
import type { MetaFormConfigInput, MetaFormSimulateInput } from "../schemas"
import type { LeadAdsOverviewDto, MetaFormDetailDto, MetaFormListItemDto, MetaSimulationDto } from "../types"
import { mapAnswers, structureChanges } from "../utils/mapping"
import { overdueReceipts, recoverableReceipts } from "../utils/retention"
import { assertCanManageLeadAds, canManageLeadAds } from "./access"
import { receiptChannels, seesEverything } from "./audience"
import { findPage, graphFailure, leadAdsUnavailable, markPageForReconnection } from "./connection-service"
import { destinationIssue } from "./destination"
import { canReceiveLead, chooseSeller } from "./distribution"
import { publishLeadAdsUpdated, publishReceiptsUpdated } from "./events"
import { kickLeadAdsQueue } from "./processing"

/** Formulários autorizados pela empresa (ZC-96): sincronização, configuração, simulação, ativação e pausa. */
const FORM_AUDIT_ENTITY = "MarketingMetaFormulario"
const conflict = () => new DomainError(409, "O formulário foi alterado por outra pessoa. Recarregue e tente de novo.", "VERSION_CONFLICT")

export async function saveForms(companyId: Types.ObjectId, pageId: string, forms: readonly MetaFormStructure[], now: Date): Promise<void> {
    for (const { formId, ...structure } of forms) {
        await MarketingMetaForm.updateOne({ companyId, pageId, formId }, { $set: { ...structure, sincronizadoEm: now } }, { upsert: true })
    }
}

export async function syncPageForms(ctx: CompanyContext, id: string, now = new Date()): Promise<void> {
    await assertCanManageLeadAds(ctx)
    const page = await findPage(ctx, id)
    if (page.estado === "desconectada" || !page.accessToken) throw new DomainError(409, "Conecte a página de novo para atualizar os formulários.", "META_PAGE_DISCONNECTED")
    const forms = await listPageForms(page.pageId, decryptSecret(page.accessToken))
    if (!forms.ok) {
        if (forms.falha === "acesso") await markPageForReconnection(page, "acesso")
        throw graphFailure(forms.falha)
    }
    await saveForms(page.companyId, page.pageId, forms.data, now)
    await publishLeadAdsUpdated(ctx.companyId)
}

export async function getOverview(ctx: CompanyContext): Promise<LeadAdsOverviewDto> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const [podeConfigurar, canaisRecebimentos, login, indisponivel, pages, forms] = await Promise.all([
        canManageLeadAds(ctx),
        receiptChannels(ctx),
        getLeadAdsLoginConfig(),
        leadAdsUnavailable(ctx.companyId),
        MarketingMetaPage.find({ companyId }).sort({ nome: 1 }).lean() as Promise<IMarketingMetaPage[]>,
        MarketingMetaForm.find({ companyId }).select("pageId ativo").lean() as Promise<IMarketingMetaForm[]>,
    ])
    return {
        podeConfigurar,
        canaisRecebimentos,
        login,
        indisponivel,
        paginas: pages.map((page) => {
            const own = forms.filter((form) => form.pageId === page.pageId)
            return {
                id: String(page._id),
                nome: page.nome,
                estado: page.estado,
                estadoLabel: PAGE_STATE_LABELS[page.estado],
                problema: page.estado === "reconectar" ? "A Meta recusou o acesso. Reconecte a página para voltar a receber." : null,
                verificadaEm: page.verificadaEm?.toISOString() ?? null,
                formularios: own.length,
                formulariosAtivos: own.filter((form) => form.ativo).length,
            }
        }),
    }
}

const listItem = (form: IMarketingMetaForm, pages: ReadonlyMap<string, string>, pendencias: number | null): MetaFormListItemDto => ({
    id: String(form._id),
    pageId: form.pageId,
    paginaNome: pages.get(form.pageId) ?? "Página removida",
    nome: form.nome,
    situacaoMeta: form.situacaoMeta,
    ativo: form.ativo,
    configurado: Boolean(form.configuracao),
    revisar: structureChanges(form, form.configuracao),
    pendencias,
    versao: form.versao,
})

const pageNames = async (companyId: string) => new Map(((await MarketingMetaPage.find({ companyId }).select("pageId nome").lean()) as IMarketingMetaPage[]).map((page) => [page.pageId, page.nome]))

/** Pendências por formulário. Ainda não têm oportunidade nem filial: só quem alcança a empresa inteira sabe quantas são. */
async function pendingCounts(ctx: CompanyContext, form?: Pick<IMarketingMetaForm, "pageId" | "formId">, now = new Date()): Promise<((item: Pick<IMarketingMetaForm, "pageId" | "formId">) => number) | null> {
    if (!(await seesEverything(ctx))) return null
    const where = { companyId: new Types.ObjectId(ctx.companyId), estado: { $in: [...BLOCKED_STATES] }, $nor: [overdueReceipts(await getRetentionPolicy(), now)], ...(form ? { pageId: form.pageId, formId: form.formId } : {}) }
    const rows = await MarketingMetaReceipt.aggregate<{ _id: { pageId: string; formId: string }; total: number }>([{ $match: where }, { $group: { _id: { pageId: "$pageId", formId: "$formId" }, total: { $sum: 1 } } }])
    return ({ pageId, formId }) => rows.find((row) => row._id.pageId === pageId && row._id.formId === formId)?.total ?? 0
}

export async function listForms(ctx: CompanyContext): Promise<MetaFormListItemDto[]> {
    assertCanReadSettings(ctx)
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const [forms, pages, pending] = await Promise.all([
        MarketingMetaForm.find({ companyId }).sort({ ativo: -1, nome: 1 }).lean() as Promise<IMarketingMetaForm[]>,
        pageNames(ctx.companyId),
        pendingCounts(ctx),
    ])
    return forms.map((form) => listItem(form, pages, pending?.(form) ?? null))
}

async function findForm(ctx: CompanyContext, id: string): Promise<IMarketingMetaForm> {
    await dbConnect()
    const form = Types.ObjectId.isValid(id) ? ((await MarketingMetaForm.findOne({ _id: id, companyId: ctx.companyId }).lean()) as IMarketingMetaForm | null) : null
    if (!form) throw new DomainError(404, "Formulário não encontrado")
    return form
}

/** Campos do CRM que uma pergunta pode preencher: os alimentados pela fonte de dados ficam de fora. */
async function availableTargets(companyId: string): Promise<Array<{ id: string; label: string }>> {
    const fields = await getActiveCustomFields(companyId, "clientes")
    return [...FIXED_TARGETS.map((id) => ({ id, label: FIXED_TARGET_LABELS[id] })), ...fields.filter((field) => field.preenchidoPor !== "fonte").map((field) => ({ id: `${CUSTOM_TARGET_PREFIX}${field.chave}`, label: field.rotulo }))]
}

export async function getForm(ctx: CompanyContext, id: string): Promise<MetaFormDetailDto> {
    assertCanReadSettings(ctx)
    const form = await findForm(ctx, id)
    const { companyId } = ctx
    // Destino e distribuição (coluna, filial, vendedores) são de quem administra; quem só consulta vê o mapeamento.
    const manages = await canManageLeadAds(ctx)
    const [pages, pending, destinos, board, branches, members] = await Promise.all([
        pageNames(companyId),
        pendingCounts(ctx, form),
        availableTargets(companyId),
        getFunnelBoard(companyId),
        Branch.find({ companyId, ativa: true }).select("nome").sort({ nome: 1 }).lean() as unknown as Promise<Array<{ _id: Types.ObjectId; nome: string }>>,
        listCompanyMembers(companyId),
    ])
    const config = form.configuracao
    return {
        ...listItem(form, pages, pending?.(form) ?? null),
        mapeamento: config && { campos: config.campos.map(({ pergunta, destino }) => ({ pergunta, destino })), autorizacoes: config.autorizacoes.map(({ aviso, finalidade }) => ({ aviso, finalidade })) },
        perguntas: form.perguntas.map((item) => ({ chave: item.chave, rotulo: item.rotulo || item.chave, tipo: item.tipo, opcoes: item.opcoes.map((option) => option.valor) })),
        avisos: form.avisos.map(({ chave, texto, premarcada }) => ({ chave, texto, premarcada })),
        configuracao: !manages || !config ? null : {
            campos: config.campos.map(({ pergunta, destino }) => ({ pergunta, destino })),
            autorizacoes: config.autorizacoes.map(({ aviso, finalidade }) => ({ aviso, finalidade })),
            coluna: config.coluna,
            filialId: config.filialId ? String(config.filialId) : null,
            distribuicao: config.distribuicao,
            alternativa: config.alternativa,
            vendedorId: config.vendedorId ? String(config.vendedorId) : null,
            rodizio: config.rodizio.map(String),
        },
        destinos,
        colunas: !manages ? [] : creatableColumns(board).map((column) => ({ id: column.key, label: column.nome })),
        filiais: !manages ? [] : branches.map((branch) => ({ id: String(branch._id), label: branch.nome })),
        vendedores: !manages ? [] : members.map((member) => ({ id: member.id, label: member.nome })),
        sincronizadoEm: form.sincronizadoEm.toISOString(),
    }
}

const sameText = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim()

/** Confere tudo contra a empresa e devolve o que será gravado. */
async function buildConfig(companyId: string, form: IMarketingMetaForm, input: MetaFormConfigInput): Promise<IMetaFormConfig> {
    const targets = new Set((await availableTargets(companyId)).map((item) => item.id))
    const campos = input.campos.map(({ pergunta, destino }) => {
        const question = form.perguntas.find((item) => item.chave === pergunta)
        if (!question) throw fieldDomainError(422, "Uma das perguntas não existe mais no formulário. Atualize e revise.", "META_QUESTION_UNKNOWN", "campos")
        if (!targets.has(destino)) throw fieldDomainError(422, `O campo escolhido para "${question.rotulo || pergunta}" não está disponível`, "META_TARGET_UNAVAILABLE", "campos")
        return { pergunta, tipo: question.tipo, destino }
    })
    const settings = input.autorizacoes.length ? await loadMarketingSettings(companyId) : null
    const autorizacoes = input.autorizacoes.map(({ aviso, finalidade }) => {
        const invalid = (message: string) => fieldDomainError(422, message, "META_DISCLAIMER_INVALID", "autorizacoes")
        const box = form.avisos.find((item) => item.chave === aviso)
        if (!box) throw invalid("A caixa de autorização não existe mais no formulário")
        if (box.premarcada) throw invalid("Caixa que já vem marcada não comprova autorização")
        if (!settings?.finalidades.includes(finalidade)) throw invalid("Esta finalidade não está habilitada em Marketing › Geral")
        const text = settings.textos.filter((item) => item.finalidade === finalidade && sameText(item.texto, box.texto)).sort((a, b) => b.versao - a.versao)[0]
        if (!text) throw invalid("O texto da caixa na Meta precisa ser igual ao texto de autorização cadastrado em Marketing › Geral")
        return { aviso, texto: box.texto, finalidade, textoVersao: text.versao }
    })
    const issue = await destinationIssue(companyId, input)
    if (issue) throw fieldDomainError(422, RECEIPT_REASONS[issue].texto, "META_DESTINATION_INVALID", issue === "coluna_indisponivel" ? "coluna" : "filialId")
    const mode = input.distribuicao === "carteira" ? input.alternativa : input.distribuicao
    if (mode === "fixo" && !(await canReceiveLead(companyId, input.vendedorId!, input.filialId))) throw fieldDomainError(422, "Este vendedor não pode receber oportunidades desta filial", "META_SELLER_INVALID", "vendedorId")
    if (mode === "rodizio") for (const id of input.rodizio) if (!(await canReceiveLead(companyId, id, input.filialId))) throw fieldDomainError(422, "Um dos vendedores do rodízio não pode receber oportunidades desta filial", "META_SELLER_INVALID", "rodizio")
    return {
        versao: (form.configuracao?.versao ?? 0) + 1,
        campos,
        autorizacoes,
        coluna: input.coluna,
        filialId: input.filialId ? new Types.ObjectId(input.filialId) : null,
        distribuicao: input.distribuicao,
        alternativa: input.distribuicao === "carteira" ? input.alternativa : null,
        vendedorId: mode === "fixo" ? new Types.ObjectId(input.vendedorId!) : null,
        rodizio: mode === "rodizio" ? input.rodizio.map((id) => new Types.ObjectId(id)) : [],
    }
}

/** A correção solta o que esperava por ela. */
async function resumeBlocked(form: IMarketingMetaForm, now: Date): Promise<void> {
    await MarketingMetaReceipt.updateMany(
        { companyId: form.companyId, pageId: form.pageId, formId: form.formId, estado: { $in: ["mapeamento", "destino", "identificacao"] }, ...recoverableReceipts(await getRetentionPolicy(), now), leadgenId: { $ne: null } },
        { $set: { estado: "retentativa", proximaEm: now, tentativas: 0 } },
    )
    await publishReceiptsUpdated(String(form.companyId))
    kickLeadAdsQueue()
}

export async function configureForm(ctx: CompanyContext, id: string, { versao, configuracao }: { versao: number; configuracao: MetaFormConfigInput }, now = new Date()): Promise<MetaFormDetailDto> {
    await assertCanManageLeadAds(ctx)
    const form = await findForm(ctx, id)
    if (form.versao !== versao) throw conflict()
    const next = await buildConfig(ctx.companyId, form, configuracao)
    const sameRotation = form.configuracao?.rodizio.map(String).join() === next.rodizio.map(String).join()
    const result = await MarketingMetaForm.updateOne({ _id: form._id, companyId: ctx.companyId, versao }, { $set: { configuracao: next, ...(sameRotation ? {} : { posicaoRodizio: 0 }) }, $inc: { versao: 1 } })
    if (result.matchedCount === 0) throw conflict()
    const summary = (config: IMetaFormConfig | null) => config && { versao: config.versao, campos: config.campos.map((item) => item.destino), finalidades: config.autorizacoes.map((item) => item.finalidade), coluna: config.coluna, filialId: config.filialId ? String(config.filialId) : null, distribuicao: config.distribuicao, alternativa: config.alternativa }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: FORM_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { configuracao: summary(form.configuracao) }, depois: { configuracao: summary(next) } })
    await resumeBlocked(form, now)
    await publishLeadAdsUpdated(ctx.companyId)
    return getForm(ctx, id)
}

/** Ativar vale só para submissões daqui em diante; pausar para de receber e mantém a configuração. */
export async function setFormActive(ctx: CompanyContext, id: string, { versao, ativo }: { versao: number; ativo: boolean }, now = new Date()): Promise<MetaFormDetailDto> {
    await assertCanManageLeadAds(ctx)
    const form = await findForm(ctx, id)
    if (form.versao !== versao) throw conflict()
    if (form.ativo === ativo) return getForm(ctx, id)
    if (ativo) {
        const reason = await leadAdsUnavailable(ctx.companyId)
        if (reason) throw new DomainError(409, reason, "MARKETING_DISABLED")
        if (!form.configuracao) throw new DomainError(409, "Configure o destino e os campos antes de ativar.", "META_FORM_NOT_CONFIGURED")
        if (structureChanges(form, form.configuracao).length > 0) throw new DomainError(409, RECEIPT_REASONS.estrutura_alterada.texto, "META_FORM_CHANGED")
        if (!(await MarketingMetaPage.exists({ companyId: ctx.companyId, pageId: form.pageId, estado: "operacional" }))) throw new DomainError(409, "Reconecte a página antes de ativar o formulário.", "META_PAGE_DISCONNECTED")
        const issue = await destinationIssue(ctx.companyId, form.configuracao)
        if (issue) throw new DomainError(409, RECEIPT_REASONS[issue].texto, "META_DESTINATION_INVALID")
    }
    const result = await MarketingMetaForm.updateOne({ _id: form._id, companyId: ctx.companyId, versao }, { $set: { ativo, ...(ativo ? { ativadoEm: now } : {}) }, $inc: { versao: 1 } })
    if (result.matchedCount === 0) throw conflict()
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: FORM_AUDIT_ENTITY, entidadeId: id, acao: "ATUALIZAR", antes: { ativo: form.ativo }, depois: { ativo } })
    await publishLeadAdsUpdated(ctx.companyId)
    return getForm(ctx, id)
}

/** Percorre o mesmo mapeamento e a mesma distribuição com respostas fictícias: nada é gravado nem consultado na Meta. */
export async function simulateForm(ctx: CompanyContext, id: string, input: MetaFormSimulateInput): Promise<MetaSimulationDto> {
    await assertCanManageLeadAds(ctx)
    const form = await findForm(ctx, id)
    const { companyId } = ctx
    const config = input.configuracao ? await buildConfig(companyId, form, input.configuracao) : form.configuracao
    if (!config) throw new DomainError(409, "Configure o destino e os campos antes de simular.", "META_FORM_NOT_CONFIGURED")
    const { pessoa, itens } = mapAnswers(form, config, input.respostas.map(({ pergunta, valor }) => ({ pergunta, valores: valor ? [valor] : [] })), await getActiveCustomFields(companyId, "clientes"))
    const filialId = config.filialId ? String(config.filialId) : null
    const [board, branch, members, chosen, issue] = await Promise.all([
        getFunnelBoard(companyId),
        filialId ? (Branch.findOne({ _id: filialId, companyId }).select("nome").lean() as unknown as Promise<{ nome: string } | null>) : null,
        listCompanyMembers(companyId),
        chooseSeller({ companyId: form.companyId, posicaoRodizio: form.posicaoRodizio, configuracao: config }, { filialId, carteiraId: null }),
        destinationIssue(companyId, config),
    ])
    const changed = structureChanges(form, config)
    const identified = Boolean((pessoa.nome && pessoa.celular) || pessoa.documento)
    const problems = [...(changed.length ? [RECEIPT_REASONS.estrutura_alterada.texto] : []), ...(issue ? [RECEIPT_REASONS[issue].texto] : []), ...(chosen.ok ? [] : [RECEIPT_REASONS.vendedor_indisponivel.texto]), ...(identified ? [] : [RECEIPT_REASONS.identificacao_insuficiente.texto])]
    const notes = [
        ...(pessoa.documento && !(pessoa.nome && pessoa.celular) ? ["Sem nome e celular, a oportunidade só é criada se o CPF/CNPJ já for de um cliente."] : []),
        ...(config.distribuicao === "carteira" ? ["Cliente que já tem vendedor na carteira vai para esse vendedor."] : []),
        ...(config.autorizacoes.length === 0 ? ["Sem caixa de autorização relacionada, a origem publicitária fica restrita."] : []),
    ]
    return {
        ok: problems.length === 0,
        resultado: problems.length === 0 ? "A oportunidade seria criada no funil." : "A oportunidade não seria criada com estes dados.",
        campos: itens,
        coluna: creatableColumns(board).find((column) => column.key === config.coluna)?.nome ?? "Coluna indisponível",
        filial: branch?.nome ?? null,
        responsavel: chosen.ok ? (members.find((member) => member.id === chosen.responsavelId)?.nome ?? DISTRIBUTION_LABELS.sem_responsavel) : "Nenhum vendedor disponível",
        avisos: [...problems, ...notes],
    }
}
