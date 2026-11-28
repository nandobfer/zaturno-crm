import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Offer } from "@/lib/db/models/Offer"
import type { CompanyContext } from "@/lib/auth/context"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { formatDocument } from "@/features/clients/utils/document"
import { ALL_UFS } from "@/features/products/pricing"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { offerWindowOf } from "@/features/funnel/utils/offer-window"
import { agentQuoteDays, quoteValidityLine } from "@/features/funnel/utils/quote-validity"
import type { QuoteRequest } from "../engine/types"
import { saleAreaOf } from "./commerce-service"
import { portfolioSeller } from "./portfolio-seller"

/** Código da cotação no simulador (nenhuma cotação é criada; o turno só entra no log do Simulador, ZC-70). */
export const SIMULATED_QUOTE_CODE = "Simulação"

interface SimulatedQuoteInput {
    ctx: CompanyContext
    clientId: Types.ObjectId | null
    contatoNome: string
    request: QuoteRequest
    /** Validade configurada na aba do agente. */
    prazoDias: number | null
    now?: Date
}

/**
 * Simulador: o conteúdo do PDF que o agente enviaria, com as MESMAS regras do envio real (filial e
 * UF dos preços, validade limitada ao fim da oferta mais próxima, vendedor da carteira no rodapé).
 * Só leitura: nada é criado nem enviado.
 */
export async function simulatedQuoteDocument({ ctx, clientId, contatoNome, request, prazoDias, now = new Date() }: SimulatedQuoteInput): Promise<QuotePreviewDto> {
    const companyId = ctx.companyId
    const offerIds = [...new Set(request.itens.flatMap((item) => (item.ofertaId && Types.ObjectId.isValid(item.ofertaId) ? [item.ofertaId] : [])))]
    const [area, client, offers, seller, logoUrl] = await Promise.all([
        saleAreaOf(companyId, clientId),
        clientId ? Client.findOne({ _id: clientId, companyId }).select("razaoSocial documento").lean() : null,
        offerIds.length ? (Offer.find({ _id: { $in: offerIds.map((id) => new Types.ObjectId(id)) }, companyId }).select("_id nome vigencia").lean() as Promise<Array<{ _id: Types.ObjectId; nome: string; vigencia?: { fim?: Date | null } }>>) : [],
        clientId ? portfolioSeller({ companyId: new Types.ObjectId(companyId), clientId, filialId: null }) : null,
        getCompanyLogoUrl(ctx.company.logoKey),
    ])
    const ends = new Map(offers.map((offer) => [String(offer._id), offer.vigencia?.fim ?? null]))
    const descricao = (item: QuoteRequest["itens"][number]) => (item.sku ? `${item.sku} · ${item.nome}` : item.nome)
    const window = offerWindowOf(
        request.itens.flatMap((item) => (item.ofertaId && item.oferta ? [{ itemId: item.productId, descricao: descricao(item), ofertaNome: item.oferta, fim: ends.get(item.ofertaId) ?? null, encerrada: false }] : [])),
    )
    const validity = quoteValidityLine(agentQuoteDays(window, prazoDias, now), now, window)
    return {
        codigo: SIMULATED_QUOTE_CODE,
        geradaEm: new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(now),
        empresaNome: ctx.company.nome,
        logoUrl,
        filialNome: area.filialNome,
        precosUf: area.filialNome ? (area.uf === ALL_UFS ? "Todas as UFs" : area.uf) : null,
        clienteNome: client?.razaoSocial ?? "",
        clienteDocumento: client?.documento ? formatDocument(client.documento) : "",
        contatoNome,
        itens: request.itens.map((item) => ({
            descricao: descricao(item),
            unidade: item.unidade ?? "un",
            quantidade: item.quantidade,
            precoTabela: item.precoTabela,
            precoUnitario: item.precoUnitario,
            subtotal: item.subtotal,
            ofertaNome: item.oferta,
        })),
        total: request.total,
        economia: request.economia,
        validade: validity.texto,
        observacao: "",
        vendedor: seller ? { nome: seller.nome, telefone: seller.telefone, email: seller.email } : { nome: "", telefone: "", email: "" },
    }
}
