import type { Impediment } from "../../constants"
import { IMPEDIMENT_GUIDANCE } from "../meta-whatsapp/constants"

const guidance: Partial<Record<Impediment, string>> = {
    vinculo_atencao: "Confira a conexão em Formulários da Meta.",
    vinculo_pausado: "Confira a vigência da ativação. Fatos anteriores não são transmitidos.",
    formulario_ausente: "Confira o recebimento e a autorização de atribuição na origem.",
    formulario_ambiguo: "Revise os recebimentos da oportunidade antes de reprocessar.",
    formulario_configuracao: "Verifique o conjunto de dados, o formulário e os eventos ativos.",
    estagio_anterior: "Confira a origem e o histórico dos estágios anteriores. Resolva os envios incertos no Gerenciador de Eventos.",
    estagio_ordem: "Confira a ordem do mapeamento e as datas dos fatos na jornada.",
    compartilhamento_ausente: "Confira se havia autorização de compartilhamento na data do fato.",
    atribuicao_ausente: "Confira se havia autorização de atribuição na data do fato.",
}
export const guidanceFor = (code: Impediment) => guidance[code] ?? IMPEDIMENT_GUIDANCE[code] ?? null
