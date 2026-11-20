import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import { inGender, PROPOSAL_FLAG_LABEL, PROPOSAL_STATUS_LABEL, type ProposalFlag, type ProposalStatus } from "../constants"
import type { ProposalDto } from "../types"
import { proposalFlags } from "../utils/proposal-actions"

const STATUS_TONE: Record<ProposalStatus, StatusTone> = { emitida: "neutral", enviada: "info", entregue: "info", lida: "success" }
const FLAG_TONE: Record<ProposalFlag, StatusTone> = {
    substituida: "neutral",
    cancelada: "neutral",
    vencida: "danger",
    desatualizada: "warning",
    aprovada: "success",
    reprovada: "danger",
}

/** Situação de entrega (só avança) e os selos da versão, no gênero da categoria (RN-039). */
export function ProposalBadges({ proposal }: { proposal: ProposalDto }) {
    const artigo = proposal.categoria.artigo
    return (
        <span className="flex flex-wrap items-center gap-1">
            <StatusBadge tone={STATUS_TONE[proposal.status]}>{inGender(PROPOSAL_STATUS_LABEL[proposal.status], artigo)}</StatusBadge>
            {proposalFlags(proposal).map((flag) => (
                <StatusBadge key={flag} tone={FLAG_TONE[flag]} title={flag === "reprovada" && proposal.resposta.motivo ? `Motivo: ${proposal.resposta.motivo}` : undefined}>
                    {inGender(PROPOSAL_FLAG_LABEL[flag], artigo)}
                </StatusBadge>
            ))}
        </span>
    )
}
