import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { columnOf, creatableColumns, type FunnelBoardDto } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"

/** Filiais ativas e colunas de criação da empresa: o destino possível de um formulário (ZC-94). */
export interface Destinations {
    filiais: Array<{ id: string; nome: string }>
    board: FunnelBoardDto
}

export async function loadDestinations(companyId: string): Promise<Destinations> {
    const [branches, board] = await Promise.all([
        Branch.find({ companyId: new Types.ObjectId(companyId), ativa: { $ne: false } }).select("nome").sort({ nome: 1 }).lean() as unknown as Promise<Array<{ _id: Types.ObjectId; nome: string }>>,
        getFunnelBoard(companyId),
    ])
    return { filiais: branches.map((branch) => ({ id: String(branch._id), nome: branch.nome })), board }
}

export interface DestinationIssue {
    campo: "filialId" | "etapa"
    texto: string
}

export function destinationIssue({ filiais, board }: Destinations, form: { filialId: unknown; etapa: string }): DestinationIssue | null {
    if (form.filialId ? !filiais.some((branch) => branch.id === String(form.filialId)) : filiais.length > 0) {
        return { campo: "filialId", texto: form.filialId ? "A filial de destino não está mais disponível." : "Escolha a filial que recebe este formulário." }
    }
    if (!creatableColumns(board).some((column) => column.key === form.etapa)) return { campo: "etapa", texto: "A coluna inicial não aceita novos leads." }
    return null
}

export const stageName = (board: FunnelBoardDto, etapa: string) => columnOf(board, etapa)?.nome ?? null
