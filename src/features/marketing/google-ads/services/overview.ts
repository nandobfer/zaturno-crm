import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingEventDefinition, type IMarketingEventDefinition } from "@/lib/db/models/MarketingEventDefinition"
import { MarketingForm, type IMarketingForm } from "@/lib/db/models/MarketingForm"
import { MarketingGoogleConnection, type IMarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingGoogleMapping, type IMarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingSite, type IMarketingSite } from "@/lib/db/models/MarketingSite"
import { User } from "@/lib/db/models/User"
import type { CompanyContext } from "@/lib/auth/context"
import { marketingAvailability } from "../../conversions/services/availability"
import { assertMarketing } from "../../services/access"
import { MAPPING_PROBLEM_LABELS, ORIGIN_KIND_LABELS, type MappingStatus } from "../constants"
import { callbackUrl, googleApp } from "../oauth"
import type { GoogleAdsDto, GoogleConnectionDto, GoogleMappingDto } from "../types"
import { hasFullSendScope } from "./authority"
import { accountName } from "./connection-service"
import { acceptsContact } from "./mapping-service"

const UNAVAILABLE = { plano_indisponivel: "O plano da empresa não inclui Marketing: nada é enviado.", marketing_desligado: "O Marketing está desligado: ligue em Geral para enviar conversões." } as const

const connectionDto = (doc: IMarketingGoogleConnection): GoogleConnectionDto => ({
    id: String(doc._id),
    rotulo: doc.rotulo,
    situacao: doc.situacao,
    contas: doc.contas.map((item) => ({
        id: String(item._id),
        nome: item.nome || "Conta sem nome",
        gerenciadora: item.gerenciadora,
        teste: item.teste,
        selecionada: item.selecionada,
        conversoesEmOutraConta: item.conversaoContaId !== null && item.conversaoContaId !== item.contaId,
        acompanhamentoAtivo: item.conversaoContaId !== null,
        autoTagging: item.autoTagging,
        termosAceitos: item.termosAceitos,
        eclAtivo: item.eclAtivo,
    })),
    acoes: doc.acoes.map((item) => ({ id: String(item._id), nome: item.nome || "Ação sem nome", contaNome: accountName(doc.contas, item.contaId), janelaDias: item.janelaDias, umaPorClique: item.umaPorClique, primaria: item.primaria, aceitaContato: acceptsContact(doc, item.contaId) })),
    atualizadaEm: doc.atualizadaEm?.toISOString() ?? null,
    versao: doc.versao,
})

interface Names {
    events: Map<string, Pick<IMarketingEventDefinition, "nome" | "ativo">>
    sites: Map<string, string>
    forms: Map<string, string>
    users: Map<string, string>
}

function originName({ origem }: IMarketingGoogleMapping, { sites, forms }: Names): string {
    if (origem.tipo === "sites") return ORIGIN_KIND_LABELS.sites
    const site = sites.get(String(origem.siteId)) ?? "Site removido"
    return origem.tipo === "site" ? site : `${site} › ${forms.get(String(origem.formId)) ?? "Formulário removido"}`
}

function mappingDto(doc: IMarketingGoogleMapping, connection: IMarketingGoogleConnection | undefined, names: Names, podeAtivar: boolean): GoogleMappingDto {
    const event = names.events.get(String(doc.eventoId))
    const action = connection?.acoes.find((item) => item.contaId === doc.contaId && item.acaoId === doc.acaoId)
    const available = connection?.situacao === "ativa" && Boolean(action)
    const validada = doc.validada?.configuracao === doc.configuracao ? doc.validada : null
    const problema = doc.problema ? MAPPING_PROBLEM_LABELS[doc.problema] : connection?.situacao !== "ativa" ? "A conexão com o Google precisa ser refeita." : action ? null : MAPPING_PROBLEM_LABELS.destino_recusado
    const situacao: MappingStatus = doc.pausado ? "pausado" : problema ? "atencao" : doc.modo === "transmissao" ? "enviando" : "simulando"
    return {
        id: String(doc._id),
        evento: { id: String(doc.eventoId), nome: event?.nome ?? "Evento removido", ativo: event?.ativo ?? false },
        origem: { tipo: doc.origem.tipo, siteId: doc.origem.siteId ? String(doc.origem.siteId) : null, formId: doc.origem.formId ? String(doc.origem.formId) : null, nome: originName(doc, names) },
        conexaoId: String(doc.conexaoId),
        acaoId: action ? String(action._id) : null,
        contaNome: doc.contaNome,
        acaoNome: doc.acaoNome || "Ação sem nome",
        primaria: doc.primaria,
        ecl: doc.ecl,
        modo: doc.modo,
        situacao,
        problema,
        validadaEm: validada?.em.toISOString() ?? null,
        podeAtivar: podeAtivar && available && validada !== null && (doc.modo !== "transmissao" || doc.pausado || doc.problema !== null),
        configuracao: doc.configuracao,
        desde: doc.vigencias.at(-1)!.inicio.toISOString(),
        ativadoEm: doc.ativadoEm?.toISOString() ?? null,
        ativadoPorNome: doc.ativadoPor ? (names.users.get(doc.ativadoPor) ?? null) : null,
        versao: doc.versao,
    }
}

/** Tudo o que a subaba Google Ads mostra, sem identificador do Google nem segredo. */
export async function getGoogleAds(ctx: CompanyContext): Promise<GoogleAdsDto> {
    assertMarketing(ctx, "marketing.view", "marketing.configure", "marketing.manage_sends")
    await dbConnect()
    const own = { companyId: new Types.ObjectId(ctx.companyId) }
    const [connections, mappings, events, sites, forms, app, availability, podeAtivar] = await Promise.all([
        MarketingGoogleConnection.find(own, "-refreshToken -accessToken").sort({ createdAt: 1 }).lean() as Promise<IMarketingGoogleConnection[]>,
        MarketingGoogleMapping.find(own).sort({ createdAt: 1 }).lean() as Promise<IMarketingGoogleMapping[]>,
        MarketingEventDefinition.find(own, "nome ativo").sort({ createdAt: 1 }).lean() as Promise<IMarketingEventDefinition[]>,
        MarketingSite.find(own, "nome").sort({ createdAt: 1 }).lean() as Promise<IMarketingSite[]>,
        MarketingForm.find(own, "nome siteId").sort({ createdAt: 1 }).lean() as Promise<IMarketingForm[]>,
        googleApp(),
        marketingAvailability(ctx.companyId, new Date()),
        hasFullSendScope(ctx),
    ])
    const people = [...new Set(mappings.flatMap((item) => (item.ativadoPor && Types.ObjectId.isValid(item.ativadoPor) ? [item.ativadoPor] : [])))]
    const users = people.length ? ((await User.find({ _id: { $in: people } }, "nome").lean()) as unknown as Array<{ _id: Types.ObjectId; nome?: string }>) : []
    const names: Names = {
        events: new Map(events.map((item) => [String(item._id), item])),
        sites: new Map(sites.map((item) => [String(item._id), item.nome])),
        forms: new Map(forms.map((item) => [String(item._id), item.nome])),
        users: new Map(users.map((item) => [String(item._id), item.nome ?? "Pessoa sem nome"])),
    }
    const byId = new Map(connections.map((item) => [String(item._id), item]))
    return {
        configurado: Boolean(app && callbackUrl()),
        indisponivel: availability.impedimento ? UNAVAILABLE[availability.impedimento] : null,
        conexoes: connections.map(connectionDto),
        vinculos: mappings.map((item) => mappingDto(item, byId.get(String(item.conexaoId)), names, podeAtivar)),
        eventos: events.map((item) => ({ id: String(item._id), nome: item.nome, ativo: item.ativo })),
        sites: sites.map((site) => ({ id: String(site._id), nome: site.nome, formularios: forms.filter((form) => String(form.siteId) === String(site._id)).map((form) => ({ id: String(form._id), nome: form.nome })) })),
        podeAtivar,
    }
}
