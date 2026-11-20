import type { IProposal } from "@/lib/db/models/Proposal"
import { DEFAULT_CATEGORY } from "../constants"
import type { ProposalCategorySnapshotDto, ProposalDto } from "../types"
import { proposalState, type ProposalQuoteState, type ProposalState } from "../utils/proposal-state"

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

export function stateOfProposal(proposal: IProposal, quote: ProposalQuoteState | null, latestVersao: number, now = new Date()): ProposalState {
    return proposalState(
        {
            versao: proposal.versao,
            validaAte: proposal.validaAte,
            criadaEm: proposal.createdAt ?? new Date(0),
            substituidaEm: proposal.substituidaEm,
            canceladaEm: proposal.canceladaEm,
            resposta: proposal.resposta ?? null,
        },
        quote,
        latestVersao,
        now,
    )
}

/** Categoria congelada; propostas anteriores às categorias são da categoria padrão. */
export const categoryOfProposal = (proposal: Pick<IProposal, "categoria">): ProposalCategorySnapshotDto =>
    proposal.categoria ? { nome: proposal.categoria.nome, titulo: proposal.categoria.titulo, artigo: proposal.categoria.artigo } : { ...DEFAULT_CATEGORY }

export function toProposalDto(proposal: IProposal, quote: ProposalQuoteState | null, latestVersao: number, now = new Date()): ProposalDto {
    const state = stateOfProposal(proposal, quote, latestVersao, now)
    return {
        id: String(proposal._id),
        quoteId: String(proposal.quoteId),
        numero: proposal.numero,
        versao: proposal.versao,
        templateNome: proposal.templateNome,
        categoria: categoryOfProposal(proposal),
        status: proposal.status,
        substituida: state.substituida,
        cancelada: state.cancelada,
        vencida: state.vencida,
        desatualizada: state.desatualizada,
        atual: state.atual,
        cotacaoAberta: state.cotacaoAberta,
        resposta: {
            situacao: state.resposta,
            origem: state.resposta === "sem_resposta" ? null : (proposal.resposta?.origem ?? "manual"),
            motivo: proposal.resposta?.motivo ?? null,
            em: iso(proposal.resposta?.em),
            por: proposal.resposta?.userNome ?? null,
        },
        total: proposal.total,
        economia: proposal.economia ?? 0,
        validaAte: new Date(proposal.validaAte).toISOString(),
        fileName: proposal.pdf.fileName,
        envios: (proposal.envios ?? []).map((send) => ({
            id: String(send._id),
            contatoNome: send.contatoNome,
            telefone: send.telefone,
            tipo: send.tipo,
            status: send.status,
            conversationId: String(send.conversationId),
            em: new Date(send.em).toISOString(),
            userNome: send.userNome ?? null,
        })),
        criadaEm: proposal.createdAt ? new Date(proposal.createdAt).toISOString() : new Date().toISOString(),
        criadaPor: proposal.criadaPorNome ?? null,
    }
}
