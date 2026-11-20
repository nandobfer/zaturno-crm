import { Types } from "mongoose"
import { Client } from "@/lib/db/models/Client"
import { Proposal } from "@/lib/db/models/Proposal"
import type { IVisit } from "@/lib/db/models/Visit"
import { loggerFor } from "@/lib/logger"
import { getFileUrl } from "@/lib/storage/s3"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import type { VisitDto, VisitPhotoDto } from "../types"

/** Visita → DTO (issue #51). Fotos com URL assinada só no detalhe (`withPhotos`). */

interface Lookups {
    clients: Map<string, string>
    users: Map<string, string>
    proposals: Map<string, string>
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

async function photos(keys: readonly string[] | undefined, sign: boolean, companyId: string): Promise<VisitPhotoDto[]> {
    return Promise.all(
        (keys ?? []).map(async (key) => {
            if (!sign) return { key, url: null }
            try {
                return { key, url: await getFileUrl(key) }
            } catch (error) {
                loggerFor({ companyId }).warn({ err: error }, "[visitas] Falha ao assinar a foto da visita")
                return { key, url: null }
            }
        }),
    )
}

async function toDto(item: IVisit, lookups: Lookups, sign: boolean): Promise<VisitDto> {
    const companyId = String(item.companyId)
    const checkin = item.checkin
    const checkout = item.checkout
    const answers = checkout?.respostas ?? []
    // Campos "Fotos" do formulário guardam as chaves: no detalhe viram fotos assinadas.
    const respostas = await Promise.all(
        answers.map(async (answer) => ({
            campoId: answer.campoId,
            nome: answer.nome,
            tipo: answer.tipo,
            valor: answer.tipo === "fotos" && Array.isArray(answer.valor) ? await photos(answer.valor as string[], sign, companyId) : answer.valor,
        })),
    )
    return {
        id: String(item._id),
        clientId: String(item.clientId),
        clientNome: lookups.clients.get(String(item.clientId)) ?? "Cliente sem acesso",
        vendedorId: String(item.vendedorId),
        vendedorNome: lookups.users.get(String(item.vendedorId)) ?? null,
        appointmentId: item.appointmentId ? String(item.appointmentId) : null,
        origem: item.origem,
        status: item.status,
        data: item.data,
        planejadaInicio: item.planejadaInicio ?? null,
        planejadaFim: item.planejadaFim ?? null,
        checkin: checkin
            ? {
                  em: iso(checkin.em)!,
                  offline: checkin.offline === true,
                  localizacao: checkin.localizacao ? { latitude: checkin.localizacao.latitude, longitude: checkin.localizacao.longitude, precisao: checkin.localizacao.precisao ?? null } : null,
                  fotos: await photos(checkin.fotos, sign, companyId),
                  distanciaMetros: checkin.distanciaMetros ?? null,
                  raioMetros: checkin.raioMetros ?? null,
                  foraDoRaio: checkin.foraDoRaio === true,
                  justificativa: checkin.justificativa ?? null,
                  justificativaPendente: checkin.justificativaPendente === true,
                  definiuLocalizacaoCliente: checkin.definiuLocalizacaoCliente === true,
              }
            : null,
        checkout: checkout
            ? {
                  em: iso(checkout.em)!,
                  offline: checkout.offline === true,
                  resultado: checkout.resultado,
                  motivo: checkout.motivo ? { id: checkout.motivo.id, nome: checkout.motivo.nome, texto: checkout.motivo.texto ?? null } : null,
                  proposal: checkout.proposalId ? { id: String(checkout.proposalId), numero: lookups.proposals.get(String(checkout.proposalId)) ?? "Proposta" } : null,
                  respostas,
                  fotos: await photos(checkout.fotos, sign, companyId),
                  duracaoMin: checkout.duracaoMin,
                  aposFechamento: checkout.aposFechamento === true,
              }
            : null,
        fechadaAutomaticamenteEm: iso(item.fechadaAutomaticamenteEm),
    }
}

export async function visitDtos(companyId: string, items: readonly IVisit[], options: { withPhotos?: boolean } = {}): Promise<VisitDto[]> {
    if (!items.length) return []
    const clientIds = [...new Set(items.map((item) => String(item.clientId)))].map((id) => new Types.ObjectId(id))
    const proposalIds = items.flatMap((item) => (item.checkout?.proposalId ? [item.checkout.proposalId] : []))
    const [clients, users, proposals] = await Promise.all([
        Client.find({ companyId, _id: { $in: clientIds } }).select("razaoSocial").lean(),
        userDisplayNames(items.map((item) => item.vendedorId)),
        proposalIds.length ? Proposal.find({ companyId, _id: { $in: proposalIds } }).select("numero versao").lean() : Promise.resolve([]),
    ])
    const lookups: Lookups = {
        clients: new Map(clients.map((client) => [String(client._id), client.razaoSocial as string])),
        users,
        proposals: new Map(proposals.map((proposal) => [String(proposal._id), proposal.versao > 1 ? `${proposal.numero} v${proposal.versao}` : proposal.numero])),
    }
    return Promise.all(items.map((item) => toDto(item, lookups, options.withPhotos === true)))
}
