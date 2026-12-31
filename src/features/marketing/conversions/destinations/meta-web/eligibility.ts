import type { ConversionFact, Impediment } from "../../constants"
import type { ConversionChannel, ConversionEnvelope, DeliveryAssessment } from "../../destination-contract"
import { ACTION_SOURCE_OF, PIXEL_WINDOW_MS, PURCHASE_EVENT, type PixelMode, type WebConnectionMode } from "./constants"
import { hasMatch, type MatchData } from "./payload"

/** Regras próprias da Meta Ads (ZC-99), somadas às da ocorrência. Puro: vale igual na simulação e no envio. */

export interface WebCase {
    modo: "simulacao" | "transmissao"
    acontecimento: ConversionFact
    eventoMeta: string
    ocorridaEm: Date
    now: Date
    valor: ConversionEnvelope["valor"]
    vinculo: { modo: WebConnectionMode; atencao: boolean; datasetId: string; pixel: { modo: PixelMode; pixelId: string | null } } | null
    /** Mais de um vínculo transmitindo recebe o mesmo fato. */
    ambiguo: boolean
    /** `null` = ninguém informou onde aconteceu. */
    canal: ConversionChannel | null
    /** Só nos envios de formulário: o envio é deste lead e contato, e o vínculo atende o site. */
    envio: { corresponde: boolean; atendido: boolean; pagina: string | null; navegador: string | null; chaveComum: boolean } | null
    /** O lead nasceu de um formulário, que já tem o próprio fato. */
    leadDeFormulario: boolean
    /** Sem as duas autorizações os dados do contato nem são lidos: `null`. */
    correspondencia: MatchData | null
}

export function assessWebCase(input: WebCase): Impediment[] {
    const { vinculo, valor } = input
    const impediments: Impediment[] = []
    if (!vinculo || vinculo.atencao || vinculo.modo === "revogado") impediments.push("vinculo_atencao")
    else if (input.modo === "transmissao" && vinculo.modo !== "transmissao") impediments.push("vinculo_pausado")
    if (input.ambiguo) impediments.push("destino_ambiguo")
    if (input.eventoMeta === PURCHASE_EVENT && !(valor && valor.total > 0 && /^[A-Z]{3}$/.test(valor.moeda))) impediments.push("valor_ausente")
    if (input.acontecimento === "criacao_lead" && input.leadDeFormulario) impediments.push("formulario_ja_registrado")
    impediments.push(...(input.acontecimento === "submissao_site" ? siteImpediments(input) : channelImpediments(input.canal)))
    if (input.correspondencia && !hasMatch(input.correspondencia)) impediments.push("sinais_insuficientes")
    return [...new Set(impediments)]
}

function channelImpediments(canal: ConversionChannel | null): Impediment[] {
    if (!canal) return ["canal_nao_informado"]
    return ACTION_SOURCE_OF[canal] ? [] : ["canal_de_mensagem"]
}

function siteImpediments({ envio, vinculo, correspondencia, ocorridaEm, now }: WebCase): Impediment[] {
    if (!envio?.corresponde) return ["envio_nao_identificado"]
    const impediments: Impediment[] = envio.atendido ? [] : ["vinculo_atencao"]
    if (correspondencia) {
        if (!envio.navegador) impediments.push("sinais_da_visita_ausentes")
        if (!envio.pagina) impediments.push("pagina_ausente")
    }
    if (vinculo?.pixel.modo !== "existente") return impediments
    // O mesmo evento só é reconhecido com o conjunto de dados, o nome e a chave iguais, dentro da janela da Meta.
    if (vinculo.pixel.pixelId !== vinculo.datasetId) impediments.push("pixel_divergente")
    if (correspondencia && !envio.chaveComum) impediments.push("pixel_sem_chave")
    if (now.getTime() - ocorridaEm.getTime() >= PIXEL_WINDOW_MS) impediments.push("pixel_janela_vencida")
    return impediments
}

export type WebStanding = "elegivel" | "aguardando" | "bloqueado" | "expirado"

/** Só a falta do canal deixa aguardando; qualquer outro impedimento bloqueia, e o prazo encerra. */
export function webStanding({ impedimentos, prazo }: Pick<DeliveryAssessment, "impedimentos" | "prazo">): WebStanding {
    if (prazo.expirado) return "expirado"
    if (impedimentos.length === 0) return "elegivel"
    return impedimentos.every((item) => item === "canal_nao_informado") ? "aguardando" : "bloqueado"
}
