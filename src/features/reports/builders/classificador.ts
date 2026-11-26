import { INDICATION_LABELS, REPURCHASE_LABELS } from "@/features/classificador/constants"
import type { IndicationResultsDto, OpportunitiesResponse, OpportunityDto, ResponseRate } from "@/features/classificador/types"
import { tableSection } from "../utils/format"
import type { BuiltReport } from "./dashboard"

/** Construtores dos relatórios do Agente Classificador (ZC-30), com os rótulos da tela. */

const rate = (value: ResponseRate) => (value.taxa === null ? null : Math.round(value.taxa * 1000) / 10)

/**
 * `totais` é o do serviço (momento/atrasado por classe no filtro INTEIRO): os indicadores batem com a tela mesmo quando
 * a lista foi cortada pelo limite de linhas.
 */
export function buildOpportunities(items: OpportunityDto[], total: number, totais: OpportunitiesResponse["totais"]): BuiltReport {
    const momento = totais.reduce((sum, row) => sum + row.momento, 0)
    const atrasados = totais.reduce((sum, row) => sum + row.atrasado, 0)
    return {
        secoes: [
            {
                tipo: "indicadores",
                titulo: "Oportunidades",
                itens: [
                    { rotulo: "Clientes", valor: total, formato: "numero" },
                    { rotulo: "No momento de recompra", valor: momento, formato: "numero" },
                    { rotulo: "Atrasados", valor: atrasados, formato: "numero" },
                ],
            },
            tableSection(
                "Clientes",
                [
                    { rotulo: "Cliente", formato: "texto" },
                    { rotulo: "Classe", formato: "texto" },
                    { rotulo: "Recompra", formato: "texto" },
                    { rotulo: "Vendedor", formato: "texto" },
                    { rotulo: "Filial", formato: "texto" },
                    { rotulo: "Última compra", formato: "data" },
                    { rotulo: "Próxima compra", formato: "data" },
                ],
                items.map((item) => [item.razaoSocial, item.classe?.nome ?? null, REPURCHASE_LABELS[item.recompra], item.vendedorNome, item.filialNome, item.ultimaCompraEm, item.proximaCompraEm]),
                items.length < total ? `Mostrando ${items.length.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} clientes.` : null,
            ),
        ],
        resumo: `${total} clientes no momento de recompra ou atrasados, ${atrasados} atrasados.`,
    }
}

export function buildIndicationResults(dto: IndicationResultsDto): BuiltReport {
    return {
        secoes: [
            tableSection(
                "Por campanha",
                [
                    { rotulo: "Campanha", formato: "texto" },
                    { rotulo: "Indicados: enviados", formato: "numero", totalizar: true },
                    { rotulo: "Indicados: resposta", formato: "percentual" },
                    { rotulo: "Não indicados: enviados", formato: "numero", totalizar: true },
                    { rotulo: "Não indicados: resposta", formato: "percentual" },
                    { rotulo: "Diferença (p.p.)", formato: "numero" },
                ],
                dto.campanhas.map((row) => [`${row.codigo} · ${row.nome}`, row.indicados.enviados, rate(row.indicados), row.naoIndicados.enviados, rate(row.naoIndicados), row.diferencaPp]),
            ),
            tableSection(
                "Por motivo da indicação",
                [{ rotulo: "Motivo", formato: "texto" }, { rotulo: "Enviados", formato: "numero", totalizar: true }, { rotulo: "Respostas", formato: "numero", totalizar: true }, { rotulo: "Taxa de resposta", formato: "percentual" }],
                dto.porMotivo.map((row) => [INDICATION_LABELS[row.motivo] ?? row.motivo, row.enviados, row.respostas, rate(row)]),
            ),
            tableSection(
                "Por classe",
                [{ rotulo: "Classe", formato: "texto" }, { rotulo: "Enviados", formato: "numero", totalizar: true }, { rotulo: "Respostas", formato: "numero", totalizar: true }, { rotulo: "Taxa de resposta", formato: "percentual" }],
                dto.porClasse.map((row) => [row.nome, row.enviados, row.respostas, rate(row)]),
            ),
        ],
        resumo: `Resultado das indicações em ${dto.campanhas.length} campanhas.`,
    }
}
