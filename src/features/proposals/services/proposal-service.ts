import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { nextSequence } from "@/lib/db/models/Counter"
import { Proposal, type IProposal } from "@/lib/db/models/Proposal"
import { ProposalTemplate, type IProposalTemplate } from "@/lib/db/models/ProposalTemplate"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { User } from "@/lib/db/models/User"
import type { ILead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { proposalPdfKey } from "@/lib/storage/keys"
import { getFileUrl, uploadFile } from "@/lib/storage/s3"
import { formatDocument } from "@/features/clients/utils/document"
import { claimClientOnSale } from "@/features/clients/services/client-owner-sale"
import { findScopedLead } from "@/features/funnel/services/lead-access"
import { assertOfferWindow } from "@/features/funnel/services/quote-offers"
import { quoteConditionTexts } from "@/features/funnel/services/quote-conditions"
import { ALL_UFS } from "@/features/products/pricing"
import { assertQuoteWritable, clientFilial, quoteSavings } from "@/features/funnel/services/quote-service"
import { branchNames } from "@/features/offers/services/offer-dto"
import { loadTemplateImage, pdfBrandColor, renderProposalPdf } from "../pdf/render-proposal-pdf"
import type { ProposalResponseStatus } from "../constants"
import type { ProposalEmitInput, ProposalResultInput } from "../schemas"
import type { ProposalDto, ProposalPreviewContextDto, ProposalRevalidationDto, ProposalTemplateDto } from "../types"
import { canRecordResult } from "../utils/proposal-state"
import { documentTitle, formatProposalNumber, proposalFileName, proposalVariables, validUntil } from "../utils/proposal-text"
import { categoriesById } from "./proposal-category-service"
import { categoryOfProposal, stateOfProposal, toProposalDto } from "./proposal-dto"
import { applyPriceChanges, latestIsExpired, plannedPriceChanges, toRevalidationDto } from "./proposal-revalidation"
import { categoryOfTemplate, toTemplateDto } from "./proposal-template-service"

/**
 * Propostas (ficha do cliente): emitidas a partir de uma cotação ABERTA do lead, com um modelo da
 * filial do cliente (ou de todas). A emissão congela itens, texto, condições e variáveis e gera o
 * PDF no storage. Número sequencial por empresa; gerar de novo a partir da mesma cotação cria a
 * versão seguinte (mesmo número) e marca as anteriores como substituídas. Escopo = o do lead.
 */

const round2 = (value: number) => Math.round(value * 100) / 100
export const proposalNotFound = () => new DomainError(404, "Proposta não encontrada")
/** Falha ao gerar ou guardar o arquivo (MSG-027): o detalhe técnico vai só para o log. */
export const proposalFileUnavailable = () =>
    new DomainError(503, "Não foi possível gerar a proposta agora. Tente de novo em instantes; se continuar, avise o administrador.", "PROPOSAL_FILE_UNAVAILABLE")

export async function findLeadForProposals(ctx: CompanyContext, leadId: string): Promise<ILead> {
    return findScopedLead(ctx, leadId, "proposals.view")
}

export async function findScopedProposal(ctx: CompanyContext, leadId: string, proposalId: string): Promise<{ lead: ILead; proposal: IProposal }> {
    const lead = await findLeadForProposals(ctx, leadId)
    if (!Types.ObjectId.isValid(proposalId)) throw proposalNotFound()
    const proposal = (await Proposal.findOne({ _id: proposalId, companyId: ctx.companyId, leadId: lead._id }).lean()) as IProposal | null
    if (!proposal) throw proposalNotFound()
    return { lead, proposal }
}

async function leadClient(ctx: CompanyContext, lead: ILead) {
    if (!lead.clientId) throw new DomainError(409, "Vincule um cliente a este lead para gerar propostas", "LEAD_WITHOUT_CLIENT")
    const client = await Client.findOne({ _id: lead.clientId, companyId: ctx.companyId }).select("razaoSocial nomeFantasia documento cidade uf filialId vendedorId").lean()
    if (!client) throw new DomainError(404, "Cliente não encontrado")
    return client
}

/** Modelos que valem para a filial do cliente: os dela primeiro, depois os de todas as filiais. */
function templatesForBranch(ctx: CompanyContext, filialId: Types.ObjectId | null | undefined) {
    return { companyId: ctx.companyId, $or: filialId ? [{ filialId: null }, { filialId }] : [{ filialId: null }] }
}

export async function listLeadProposals(ctx: CompanyContext, leadId: string): Promise<ProposalDto[]> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    const rows = (await Proposal.find({ companyId: ctx.companyId, leadId: lead._id }).sort({ createdAt: -1 }).lean()) as IProposal[]
    const quotes = await quoteStates(ctx, [...new Set(rows.map((row) => String(row.quoteId)))])
    const latest = latestVersions(rows)
    const now = new Date()
    return rows.map((row) => toProposalDto(row, quotes.get(String(row.quoteId)) ?? null, latest.get(String(row.quoteId)) ?? row.versao, now))
}

type QuoteState = Pick<IQuote, "status" | "itensAlteradosEm">

export async function quoteStates(ctx: CompanyContext, quoteIds: string[]): Promise<Map<string, QuoteState>> {
    if (quoteIds.length === 0) return new Map()
    const rows = (await Quote.find({ companyId: ctx.companyId, _id: { $in: quoteIds } }).select("_id status itensAlteradosEm").lean()) as Array<QuoteState & { _id: Types.ObjectId }>
    return new Map(rows.map((row) => [String(row._id), { status: row.status, itensAlteradosEm: row.itensAlteradosEm ?? null }]))
}

export function latestVersions(rows: Pick<IProposal, "quoteId" | "versao">[]): Map<string, number> {
    const latest = new Map<string, number>()
    for (const row of rows) latest.set(String(row.quoteId), Math.max(latest.get(String(row.quoteId)) ?? 0, row.versao))
    return latest
}

/** DTO de uma proposta com o estado calculado (cotação de origem e versão mais recente). */
export async function proposalDtoOf(ctx: CompanyContext, proposal: IProposal): Promise<ProposalDto> {
    const [quotes, latest] = await Promise.all([
        quoteStates(ctx, [String(proposal.quoteId)]),
        Proposal.findOne({ companyId: ctx.companyId, quoteId: proposal.quoteId }).sort({ versao: -1 }).select("versao").lean() as Promise<Pick<IProposal, "versao"> | null>,
    ])
    return toProposalDto(proposal, quotes.get(String(proposal.quoteId)) ?? null, latest?.versao ?? proposal.versao)
}

/** Estado calculado da proposta (guardas de envio e de resposta). */
export async function proposalStateOf(ctx: CompanyContext, proposal: IProposal) {
    const [quotes, latest] = await Promise.all([
        quoteStates(ctx, [String(proposal.quoteId)]),
        Proposal.findOne({ companyId: ctx.companyId, quoteId: proposal.quoteId }).sort({ versao: -1 }).select("versao").lean() as Promise<Pick<IProposal, "versao"> | null>,
    ])
    return { state: stateOfProposal(proposal, quotes.get(String(proposal.quoteId)) ?? null, latest?.versao ?? proposal.versao), latestVersao: latest?.versao ?? proposal.versao }
}

export async function listLeadProposalTemplates(ctx: CompanyContext, leadId: string): Promise<ProposalTemplateDto[]> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    const client = await leadClient(ctx, lead)
    const [rows, branches, categories] = await Promise.all([
        ProposalTemplate.find(templatesForBranch(ctx, client.filialId)).sort({ nome: 1 }).lean() as Promise<IProposalTemplate[]>,
        branchNames(ctx.companyId),
        categoriesById(ctx.companyId),
    ])
    // Pela ordem das categorias; dentro de cada uma, os da filial do cliente antes dos de todas (RN-024).
    const rank = (row: IProposalTemplate) => categoryOfTemplate(row, categories).ordem * 2 + (row.filialId ? 0 : 1)
    const ordered = [...rows].sort((a, b) => rank(a) - rank(b) || a.nome.localeCompare(b.nome, "pt-BR"))
    return Promise.all(ordered.map((row) => toTemplateDto(row, branches, false, categories)))
}

async function seller(ctx: CompanyContext) {
    const user = await User.findById(ctx.auth.userId).select("nome email telefone").lean()
    return { nome: user?.nome ?? ctx.auth.user.nome ?? "", email: user?.email ?? ctx.auth.user.email ?? "", telefone: user?.telefone ?? "" }
}

/** Vendedor do cliente (`{{responsavel.vendedor}}`): responsável do lead ou do cliente. */
async function responsibleName(lead: ILead, client: { vendedorId?: Types.ObjectId | null }): Promise<string | null> {
    const id = lead.responsavelId ?? client.vendedorId ?? null
    if (!id) return null
    const user = await User.findById(id).select("nome").lean()
    return user?.nome ?? null
}

async function principalContactName(ctx: CompanyContext, clientId: Types.ObjectId, contactId?: string): Promise<string | null> {
    if (contactId) {
        const chosen = await Contact.findOne({ _id: contactId, companyId: ctx.companyId, clientId, arquivadoEm: null }).select("nome").lean()
        if (!chosen) throw new DomainError(404, "Contato não encontrado")
        return chosen.nome
    }
    const main = await Contact.findOne({ companyId: ctx.companyId, clientId, arquivadoEm: null }).sort({ principal: -1, createdAt: 1 }).select("nome").lean()
    return main?.nome ?? null
}

/**
 * Valores da prévia (o servidor recalcula tudo ao emitir). Com `quoteId`, a filial é a da venda da
 * cotação, como no PDF emitido; sem ela (ou cotação antiga), a filial do cliente.
 */
export async function proposalPreviewContext(ctx: CompanyContext, leadId: string, quoteId?: string | null): Promise<ProposalPreviewContextDto> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    const client = await leadClient(ctx, lead)
    const quote = quoteId
        ? ((await Quote.findOne({ _id: quoteId, companyId: ctx.companyId, leadId: lead._id }).select("filialVenda").lean()) as Pick<IQuote, "filialVenda"> | null)
        : null
    const [vendedor, branch, contato, responsavelNome] = await Promise.all([
        seller(ctx),
        quote?.filialVenda
            ? { nome: quote.filialVenda.nome }
            : client.filialId
              ? Branch.findOne({ _id: client.filialId, companyId: ctx.companyId }).select("nome").lean()
              : null,
        principalContactName(ctx, client._id),
        responsibleName(lead, client),
    ])
    return {
        empresaNome: ctx.company.nome,
        filialNome: branch?.nome ?? "",
        clienteNome: client.razaoSocial,
        clienteNomeFantasia: client.nomeFantasia ?? null,
        clienteDocumento: formatDocument(client.documento),
        clienteCidade: client.cidade ?? "",
        clienteUf: client.uf ?? "",
        responsavelNome,
        vendedorNome: vendedor.nome,
        vendedorTelefone: vendedor.telefone,
        vendedorEmail: vendedor.email,
        contatoPrincipalNome: contato ?? client.razaoSocial,
    }
}

async function nextNumber(ctx: CompanyContext, quoteId: Types.ObjectId): Promise<{ numero: string; versao: number }> {
    const previous = (await Proposal.findOne({ companyId: ctx.companyId, quoteId }).sort({ versao: -1 }).select("numero versao").lean()) as Pick<IProposal, "numero" | "versao"> | null
    if (previous) return { numero: previous.numero, versao: previous.versao + 1 }
    return { numero: formatProposalNumber(await nextSequence(`proposal:${ctx.companyId}`)), versao: 1 }
}

export async function emitProposal(ctx: CompanyContext, leadId: string, input: ProposalEmitInput): Promise<ProposalDto> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    assertQuoteWritable(lead)
    const client = await leadClient(ctx, lead)
    let quote = (await Quote.findOne({ _id: input.quoteId, companyId: ctx.companyId, leadId: lead._id }).lean()) as IQuote | null
    if (!quote) throw new DomainError(404, "Cotação não encontrada")
    if (quote.status !== "aberta") throw new DomainError(409, "Só cotações abertas geram proposta.", "QUOTE_CLOSED")
    if (quote.itens.length === 0) throw new DomainError(409, "Não há cotação aberta com itens. Crie uma cotação para gerar a proposta.", "QUOTE_EMPTY")
    const template = (await ProposalTemplate.findOne({ ...templatesForBranch(ctx, client.filialId), _id: input.templateId }).lean()) as IProposalTemplate | null
    if (!template) throw new DomainError(404, "Modelo de proposta não disponível para a filial do cliente.", "TEMPLATE_NOT_AVAILABLE")

    // Nova versão de proposta vencida: preços revalidados, com o antes e depois confirmado (RN-019).
    if (await latestIsExpired(ctx.companyId, quote._id)) {
        const changes = await plannedPriceChanges(ctx.companyId, client.filialId ? String(client.filialId) : null, quote)
        if (changes.length > 0) {
            if (!input.confirmarPrecos) throw new DomainError(409, "Os preços mudaram desde a proposta vencida. Confirme os novos preços para gerar a nova versão.", "PRICES_CHANGED", toRevalidationDto(quote, changes, true))
            quote = await applyPriceChanges(ctx, quote, changes)
        }
    }
    // A proposta só vale até o fim da oferta mais próxima entre os itens (D3).
    await assertOfferWindow(ctx.companyId, client.filialId ? String(client.filialId) : null, quote, input.validadeDias, "proposta")

    const [vendedor, branch, contatoNome, responsavelNome, categories] = await Promise.all([
        seller(ctx),
        // A filial que vende (da cotação); cotação antiga sem ela: a filial do cliente.
        quote.filialVenda
            ? { nome: quote.filialVenda.nome }
            : client.filialId
              ? Branch.findOne({ _id: client.filialId, companyId: ctx.companyId }).select("nome").lean()
              : null,
        principalContactName(ctx, client._id, input.contactId),
        responsibleName(lead, client),
        categoriesById(ctx.companyId),
    ])
    const category = categoryOfTemplate(template, categories)
    const categoria = { nome: category.nome, titulo: category.titulo, artigo: category.artigo }
    const { numero, versao } = await nextNumber(ctx, quote._id)
    const emitidaEm = new Date()
    const validaAte = validUntil(emitidaEm, input.validadeDias)
    // Parcelado de cada item (#267): o da oferta na UF da venda ou o da tabela, congelado na emissão.
    const condicoes = await quoteConditionTexts(ctx.companyId, quote.itens, quote.filialVenda?.uf ?? ALL_UFS, emitidaEm)
    const itens = quote.itens.map((item) => ({
        descricao: item.descricao,
        unidade: item.unidade ?? "un",
        quantidade: item.quantidade,
        precoTabela: item.precoTabela ?? null,
        precoUnitario: item.precoUnitario,
        subtotal: item.subtotal,
        ofertaNome: item.ofertaNome ?? null,
        condicoes: condicoes.get(String(item._id)) ?? null,
    }))
    const total = round2(quote.total)
    const economia = quoteSavings(quote.itens)
    const variaveis = proposalVariables({
        contatoNome: contatoNome ?? client.razaoSocial,
        clienteNome: client.razaoSocial,
        clienteNomeFantasia: client.nomeFantasia ?? null,
        clienteDocumento: formatDocument(client.documento),
        clienteCidade: client.cidade ?? "",
        clienteUf: client.uf ?? "",
        responsavelNome,
        empresaNome: ctx.company.nome,
        filialNome: branch?.nome ?? "",
        vendedor,
        numero,
        total,
        economia,
        pagamento: input.pagamento,
        validaAte,
        emitidaEm,
    })

    const proposalId = new Types.ObjectId()
    const fileName = proposalFileName(numero, versao, categoria.titulo)
    const pdf = await renderProposalPdf({
        numero,
        versao,
        titulo: categoria.titulo,
        artigo: categoria.artigo,
        texto: input.texto,
        variaveis,
        itens,
        total,
        economia,
        empresaNome: ctx.company.nome,
        filialNome: branch?.nome ?? "",
        brandColor: pdfBrandColor(ctx.company.cores?.primaria),
        imagem: await loadTemplateImage(template.imagem, ctx.companyId),
    })
    const key = proposalPdfKey(ctx.companyId, String(proposalId), fileName)
    try {
        await uploadFile(key, pdf.buffer, "application/pdf")
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, numero, versao }, "[proposals] Falha ao guardar o PDF da proposta")
        throw proposalFileUnavailable()
    }

    const created = new Proposal({
        _id: proposalId,
        companyId: ctx.companyId,
        leadId: lead._id,
        clientId: client._id,
        quoteId: quote._id,
        filialId: lead.filialId ?? client.filialId ?? null,
        responsavelId: lead.responsavelId ?? null,
        numero,
        versao,
        templateId: template._id,
        templateNome: template.nome,
        categoria,
        texto: input.texto,
        validadeDias: input.validadeDias,
        validaAte,
        pagamento: input.pagamento,
        itens,
        total,
        economia,
        variaveis,
        pdf: { key, fileName, size: pdf.size, sha256: pdf.sha256 },
        status: "emitida",
        substituidaEm: null,
        envios: [],
        criadaPorId: new Types.ObjectId(ctx.auth.userId),
        criadaPorNome: vendedor.nome || null,
    })
    created.set("_auditContext", createAuditContext(ctx.auth.authId))
    await created.save()
    // A versão nova substitui as anteriores da mesma cotação (que continuam guardadas como foram).
    if (versao > 1) await Proposal.updateMany({ companyId: ctx.companyId, quoteId: quote._id, _id: { $ne: proposalId }, substituidaEm: null }, { $set: { substituidaEm: emitidaEm } })

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Proposta",
        entidadeId: String(proposalId),
        acao: "EMITIR",
        depois: { numero, versao, titulo: categoria.titulo, quoteId: String(quote._id), templateId: String(template._id), total, validadeDias: input.validadeDias, pagamento: input.pagamento, validaAte: validaAte.toISOString() },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ proposalId: String(proposalId), numero, versao, size: pdf.size }, "[proposals] Proposta emitida")
    await publishLeadProposals(ctx.companyId, lead)
    return toProposalDto(created.toObject() as IProposal, { status: quote.status, itensAlteradosEm: quote.itensAlteradosEm ?? null }, versao)
}

/**
 * Prévia da revalidação para "Gerar nova versão" (TEL-008): só quando a versão atual da cotação
 * está vencida; sem itens abaixo do preço vigente, `alteracoes` fica vazio e a geração segue direto.
 */
export async function proposalRevalidation(ctx: CompanyContext, leadId: string, quoteId: string): Promise<ProposalRevalidationDto> {
    await dbConnect()
    const lead = await findLeadForProposals(ctx, leadId)
    if (!Types.ObjectId.isValid(quoteId)) throw new DomainError(404, "Cotação não encontrada")
    const quote = (await Quote.findOne({ _id: quoteId, companyId: ctx.companyId, leadId: lead._id }).lean()) as IQuote | null
    if (!quote) throw new DomainError(404, "Cotação não encontrada")
    if (quote.status !== "aberta" || !(await latestIsExpired(ctx.companyId, quote._id))) return toRevalidationDto(quote, [], false)
    const changes = await plannedPriceChanges(ctx.companyId, await clientFilial(ctx.companyId, lead.clientId), quote)
    return toRevalidationDto(quote, changes, true)
}

const RESULT_TEXT: Record<ProposalResponseStatus, string> = { sem_resposta: "Aguardando cliente", aprovada: "Aprovada", reprovada: "Reprovada" }

async function writeResult(ctx: CompanyContext, leadId: string, proposalId: string, resposta: { situacao: ProposalResponseStatus; motivo: string | null }): Promise<ProposalDto> {
    await dbConnect()
    const { lead, proposal } = await findScopedProposal(ctx, leadId, proposalId)
    const { state } = await proposalStateOf(ctx, proposal)
    const titulo = documentTitle(categoryOfProposal(proposal).titulo, proposal.numero, proposal.versao)
    if (!canRecordResult(state)) throw new DomainError(409, `${titulo} não é mais a versão vigente e não recebe resultado.`, "PROPOSAL_NOT_RESPONDABLE")
    if (state.resposta === resposta.situacao && resposta.situacao !== "reprovada") return proposalDtoOf(ctx, proposal)
    const registered = resposta.situacao === "sem_resposta"
        ? { situacao: "sem_resposta" as const, origem: null, motivo: null, em: null, userId: null, userNome: null }
        : { ...resposta, origem: "manual" as const, em: new Date(), userId: new Types.ObjectId(ctx.auth.userId), userNome: ctx.auth.user.nome ?? null }
    const updated = (await Proposal.findOneAndUpdate(
        { _id: proposal._id, companyId: ctx.companyId, substituidaEm: null, canceladaEm: null },
        { $set: { resposta: registered }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IProposal | null
    if (!updated) throw new DomainError(409, `${titulo} não é mais a versão vigente e não recebe resultado.`, "PROPOSAL_NOT_RESPONDABLE")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Proposta",
        entidadeId: String(proposal._id),
        acao: "RESPONDER",
        antes: { resultado: RESULT_TEXT[state.resposta], motivo: proposal.resposta?.motivo ?? null },
        depois: { resultado: RESULT_TEXT[resposta.situacao], motivo: resposta.motivo, origem: "manual", numero: proposal.numero, versao: proposal.versao },
    })
    // Fechou a venda (issue #86): cliente sem dono passa ao responsável; desfazer não devolve ao Bolsão.
    if (resposta.situacao === "aprovada") await claimClientOnSale(ctx, { clientId: lead.clientId, responsavelId: proposal.responsavelId ?? lead.responsavelId })
    await publishLeadProposals(ctx.companyId, lead)
    return proposalDtoOf(ctx, updated)
}

/**
 * Registrar ou trocar o resultado (RN-022): aprovar só registra (o lead e a cotação não mudam);
 * reprovar exige motivo, mantém a cotação aberta e bloqueia o reenvio. Vale na versão vigente,
 * inclusive vencida (sem mudar a validade nem liberar o envio).
 */
export async function setProposalResult(ctx: CompanyContext, leadId: string, proposalId: string, input: ProposalResultInput): Promise<ProposalDto> {
    return writeResult(ctx, leadId, proposalId, { situacao: input.resultado, motivo: input.resultado === "reprovada" ? (input.motivo ?? null) : null })
}

/** Desfazer o resultado (RN-041): volta para Aguardando cliente; não reverte conversão nem perda do lead. */
export async function undoProposalResult(ctx: CompanyContext, leadId: string, proposalId: string): Promise<ProposalDto> {
    return writeResult(ctx, leadId, proposalId, { situacao: "sem_resposta", motivo: null })
}

/** URL assinada do PDF (abrir no navegador ou baixar com o nome do arquivo). */
export async function proposalPdfUrl(ctx: CompanyContext, leadId: string, proposalId: string, download: boolean): Promise<string> {
    await dbConnect()
    const { proposal } = await findScopedProposal(ctx, leadId, proposalId)
    try {
        return await getFileUrl(proposal.pdf.key, download ? { downloadName: proposal.pdf.fileName } : {})
    } catch (error) {
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).error({ err: error, proposalId }, "[proposals] Falha ao abrir o PDF da proposta")
        throw new DomainError(503, "Não foi possível abrir o PDF agora. Tente de novo em instantes; se continuar, avise o administrador.", "PROPOSAL_FILE_UNAVAILABLE")
    }
}

/** Tempo real: a ficha e o funil refazem as consultas do lead (payload mínimo). */
export async function publishLeadProposals(companyId: string, lead: Pick<ILead, "_id" | "filialId">) {
    await publishCompanyEvent({ companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId: String(lead._id) } })
}
