import { QUEUE_PRIORITY } from "@/features/conversations/utils/queues"
import { DEFAULT_FUNNEL_BOARD, labelOf } from "@/features/funnel/board"
import { CAMPAIGN_STATUS_LABEL, GOAL_STATUS_LABEL } from "@/features/campaigns/constants"
import type { CampaignStatus } from "@/features/campaigns/constants"
import { NOT_CONTACTED_REASON_LABEL } from "@/features/campaigns/utils/recipient-contact"
import { SEGMENT_LABELS } from "@/features/sales-agent/constants"
import { NEXT_ACTION_REASON, QUEUE_LABEL, TEAM_CARD_LABEL, TEAM_CARD_ORDER } from "@/features/dashboard/constants"
import type { BaseDto, CampaignReportDto, CampaignsDashboardDto, MyDayDto, MyResultsDto, ResultsDto, SalesAgentDashboardDto, TeamDto } from "@/features/dashboard/types"
import type { Indicator } from "@/features/dashboard/utils/trend"
import { formatValue } from "@/features/dashboard/utils/format"
import type { ReportFormat } from "../constants"
import type { ReportIndicator, ReportSection } from "../types"
import { tableSection } from "../utils/format"

/**
 * Construtores PUROS dos tipos prontos (ZC-30): DTO do serviço do dashboard → seções do relatório. Os números são
 * os do DTO, sem recálculo — o mesmo filtro dá o mesmo número da tela. Rótulos iguais aos da tela.
 */

/**
 * Nome de cada coluna do funil da empresa (chave → nome), lido do quadro configurado (ZC-29). Sem o mapa
 * (relatório montado fora do serviço, em teste), vale o padrão de fábrica e, para coluna desconhecida, a chave.
 */
export type StageLabelMap = Record<string, string>

const stageLabel = (labels: StageLabelMap | undefined, key: string): string => labels?.[key] ?? labelOf(DEFAULT_FUNNEL_BOARD, key)

export interface BuiltReport {
    secoes: ReportSection[]
    resumo: string
    /** Título padrão vindo dos dados (ex.: a campanha), quando a pessoa não pediu outro. */
    titulo?: string
}

const fromIndicator = (rotulo: string, value: Indicator | null | undefined, formato: ReportFormat): ReportIndicator =>
    value ? { rotulo, valor: value.valor, formato, anterior: value.anterior, tendencia: value.tendencia } : { rotulo, valor: null, formato }

const plain = (rotulo: string, valor: number | null, formato: ReportFormat = "numero"): ReportIndicator => ({ rotulo, valor, formato })

const brl = (value: number) => formatValue(value, "brl")
const pct100 = (value: number | null | undefined) => (value === null || value === undefined ? null : Math.round(value * 1000) / 10)

export function buildMyDay(dto: MyDayDto): BuiltReport {
    const filas = QUEUE_PRIORITY.map((flag) => plain(QUEUE_LABEL[flag], dto.filas[flag] ?? 0))
    const total = QUEUE_PRIORITY.reduce((sum, flag) => sum + (dto.filas[flag] ?? 0), 0)
    return {
        secoes: [
            { tipo: "indicadores", titulo: "Minhas conversas por fila", itens: filas },
            tableSection(
                "Próximas ações",
                [{ rotulo: "Contato", formato: "texto" }, { rotulo: "Motivo", formato: "texto" }, { rotulo: "Última mensagem", formato: "data" }],
                dto.proximasAcoes.map((item) => [item.nome, NEXT_ACTION_REASON[item.motivo], item.ultimaMensagemEm]),
            ),
            tableSection("Leads quentes", [{ rotulo: "Cliente", formato: "texto" }, { rotulo: "Interesse", formato: "numero" }], dto.leadsQuentes.map((lead) => [lead.razaoSocial, lead.interesse])),
            tableSection("Recém-atribuídos a você", [{ rotulo: "Cliente", formato: "texto" }, { rotulo: "Atribuído em", formato: "data" }], dto.recemAtribuidos.map((lead) => [lead.razaoSocial, lead.em])),
        ],
        resumo: `${total} conversas nas filas, ${dto.proximasAcoes.length} próximas ações e ${dto.leadsQuentes.length} leads quentes.`,
    }
}

export function buildMyResults(dto: MyResultsDto): BuiltReport {
    return {
        secoes: [
            {
                tipo: "indicadores",
                titulo: "Indicadores do período",
                itens: [
                    fromIndicator("Convertido no período", dto.convertido, "moeda"),
                    fromIndicator("Taxa de conversão", dto.taxaConversao, "percentual"),
                    fromIndicator("Respostas recebidas", dto.respostas, "numero"),
                    fromIndicator("Tempo médio de resposta", dto.tempoMedioRespostaMin, "minutos"),
                    plain("Leads sem proposta", dto.leadsSemProposta),
                ],
            },
            {
                tipo: "indicadores",
                titulo: "Do potencial ao convertido",
                itens: [plain("Potencial em Venda quente", dto.potencialVendaQuente, "moeda"), plain("Carteira em cotação", dto.carteiraEmCotacao, "moeda"), plain("Convertido no período", dto.convertido.valor, "moeda")],
            },
        ],
        resumo: `Convertido no período: ${brl(dto.convertido.valor)}; taxa de conversão de ${formatValue(dto.taxaConversao.valor, "percent")}.`,
    }
}

export function buildTeam(dto: TeamDto, etapas?: StageLabelMap): BuiltReport {
    return {
        secoes: [
            { tipo: "indicadores", titulo: "Situação do time", itens: TEAM_CARD_ORDER.map((key) => plain(TEAM_CARD_LABEL[key], dto.cards[key]?.total ?? 0)) },
            tableSection(
                "Vendedores",
                [
                    { rotulo: "Vendedor", formato: "texto" },
                    { rotulo: "Filial", formato: "texto" },
                    { rotulo: "Conversas", formato: "numero", totalizar: true },
                    { rotulo: "Aguardando", formato: "numero", totalizar: true },
                    { rotulo: "SLA estourado", formato: "numero", totalizar: true },
                    { rotulo: "Leads ativos", formato: "numero", totalizar: true },
                    { rotulo: "Em cotação", formato: "numero", totalizar: true },
                ],
                dto.vendedores.map((row) => [row.nome, row.filiais.join(", "), row.conversas, row.aguardando, row.slaEstourado, row.leadsAtivos, row.emCotacao]),
            ),
            tableSection("Leads sem responsável", [{ rotulo: "Cliente", formato: "texto" }, { rotulo: "Etapa", formato: "texto" }], dto.leadsSemResponsavel.map((lead) => [lead.razaoSocial, stageLabel(etapas, lead.etapa)])),
        ],
        resumo: `${dto.vendedores.length} vendedores no escopo; ${dto.cards.sla_estourado?.total ?? 0} conversas com SLA estourado e ${dto.leadsSemResponsavel.length} leads sem responsável.`,
    }
}

export function buildResults(dto: ResultsDto, etapas?: StageLabelMap): BuiltReport {
    const secoes: ReportSection[] = [
        { tipo: "indicadores", titulo: "Indicadores do período", itens: [fromIndicator("Convertido no período", dto.convertido, "moeda"), fromIndicator("Cotação aceita de campanha", dto.cotacaoAceitaCampanha, "moeda")] },
        tableSection("Funil por etapa", [{ rotulo: "Etapa", formato: "texto" }, { rotulo: "Leads", formato: "numero", totalizar: true }], Object.entries(dto.funil).map(([key, total]) => [stageLabel(etapas, key), total ?? 0])),
        tableSection(
            "Convertido por filial",
            [{ rotulo: "Filial", formato: "texto" }, { rotulo: "Regional", formato: "texto" }, { rotulo: "Convertido", formato: "moeda", totalizar: true }],
            dto.porFilial.map((row) => [row.nome, row.regional, row.convertido]),
        ),
    ]
    if (dto.porRegional) secoes.push(tableSection("Convertido por regional", [{ rotulo: "Regional", formato: "texto" }, { rotulo: "Convertido", formato: "moeda", totalizar: true }], dto.porRegional.map((row) => [row.regional, row.convertido])))
    if (dto.mensal) {
        secoes.push(
            tableSection(
                "Convertido mês a mês",
                [{ rotulo: "Mês", formato: "texto" }, { rotulo: "Convertido", formato: "moeda", totalizar: true }, { rotulo: "Ano anterior", formato: "moeda", totalizar: true }],
                dto.mensal.map((row) => [row.mes, row.valor, row.anoAnterior]),
            ),
        )
    }
    if (dto.metasCampanhas) {
        const metas = dto.metasCampanhas
        secoes.push({ tipo: "indicadores", titulo: "Metas financeiras das campanhas", itens: [plain("Campanhas com meta", metas.total), plain("Atingiram a meta", metas.atingiram), plain("Realizado", metas.realizado, "moeda"), plain("Meta", metas.meta, "moeda")] })
    }
    return { secoes, resumo: `Convertido no período: ${brl(dto.convertido.valor)}, em ${dto.porFilial.length} filiais.` }
}

export function buildBase(dto: BaseDto): BuiltReport {
    return {
        secoes: [
            {
                tipo: "indicadores",
                titulo: "Base de clientes",
                itens: [
                    plain("Clientes", dto.clientes),
                    fromIndicator("Novos clientes", dto.novosClientes, "numero"),
                    plain("Com WhatsApp", dto.comWhatsapp),
                    plain("Opt-out", dto.optOut),
                    plain("Taxa de opt-out", dto.taxaOptOut, "percentual"),
                    plain("Contatos não identificados", dto.naoIdentificados),
                ],
            },
            { tipo: "indicadores", titulo: "Alcance pelo WhatsApp", itens: [plain("Alcançáveis", dto.alcance.alcancaveis), plain("Opt-out", dto.alcance.optOut), plain("Sem WhatsApp", dto.alcance.semWhatsapp)] },
            tableSection("Clientes por filial", [{ rotulo: "Filial", formato: "texto" }, { rotulo: "Clientes", formato: "numero", totalizar: true }], dto.porFilial.map((row) => [row.nome, row.clientes])),
        ],
        resumo: `${dto.clientes.toLocaleString("pt-BR")} clientes, ${dto.alcance.alcancaveis.toLocaleString("pt-BR")} alcançáveis pelo WhatsApp.`,
    }
}

const campaignStatus = (status: string) => CAMPAIGN_STATUS_LABEL[status as CampaignStatus] ?? status

export function buildCampaigns(dto: CampaignsDashboardDto): BuiltReport {
    const costs = dto.tabela.some((row) => row.custoReal !== undefined)
    const priced = dto.tabela.filter((row) => row.custoReal != null)
    const costsInBrl = priced.length > 0 && priced.every((row) => row.custoMoeda === "BRL")
    const columns = [
        { rotulo: "Campanha", formato: "texto" as const },
        { rotulo: "Situação", formato: "texto" as const },
        { rotulo: "Disparos", formato: "numero" as const, totalizar: true },
        { rotulo: "Taxa de resposta", formato: "percentual" as const },
        { rotulo: "Leads", formato: "numero" as const, totalizar: true },
        { rotulo: "Opt-outs", formato: "numero" as const, totalizar: true },
        { rotulo: "Convertido", formato: "moeda" as const, totalizar: true },
        { rotulo: "Meta financeira", formato: "percentual" as const },
        ...(costs ? [costsInBrl ? { rotulo: "Custo real", formato: "moeda" as const, totalizar: true } : { rotulo: "Custo real", formato: "texto" as const }] : []),
    ]
    const rows = dto.tabela.map((row) => [
        `${row.codigo} · ${row.nome}`,
        campaignStatus(row.status),
        row.disparos,
        row.taxaResposta,
        row.leads,
        row.optOuts,
        row.convertido,
        row.metaFinanceira ? pct100(row.metaFinanceira.progresso) : null,
        ...(costs ? [costsInBrl ? row.custoReal ?? null : row.custoReal != null && row.custoMoeda ? row.custoReal.toLocaleString("pt-BR", { style: "currency", currency: row.custoMoeda, currencyDisplay: "code" }) : null] : []),
    ])
    const secoes: ReportSection[] = [tableSection("Comparativo por campanha", columns, rows, dto.custoIndisponivel ?? (dto.custoParcial ? "Algum custo ainda pode mudar: a Meta consolida em algumas horas." : null))]
    if (dto.ativas.length) {
        secoes.unshift(
            tableSection(
                "Campanhas em andamento",
                [
                    { rotulo: "Campanha", formato: "texto" },
                    { rotulo: "Situação", formato: "texto" },
                    { rotulo: "Público", formato: "numero", totalizar: true },
                    { rotulo: "Enviados", formato: "numero", totalizar: true },
                    { rotulo: "Entregues", formato: "numero", totalizar: true },
                    { rotulo: "Respostas", formato: "numero", totalizar: true },
                    { rotulo: "Falhas", formato: "numero", totalizar: true },
                ],
                dto.ativas.map((row) => [`${row.codigo} · ${row.nome}`, campaignStatus(row.status), row.progresso?.total ?? null, row.progresso?.enviados ?? null, row.progresso?.entregues ?? null, row.progresso?.respostas ?? null, row.progresso?.falhas ?? null]),
            ),
        )
    }
    const convertido = dto.tabela.reduce((sum, row) => sum + row.convertido, 0)
    return { secoes, resumo: `${dto.tabela.length} campanhas no comparativo, com ${brl(convertido)} convertidos.` }
}

export function buildCampaignReport(dto: CampaignReportDto, etapas?: StageLabelMap): BuiltReport {
    if (!dto.campanha || !dto.relatorio) return { secoes: [{ tipo: "texto", texto: "Nenhuma campanha disparada encontrada com esses filtros." }], resumo: "Nenhuma campanha disparada encontrada." }
    const report = dto.relatorio
    const volumes = dto.indicadoresVolume.map((ref) => plain(`${ref.nome} (${ref.unidade})`, report.kpis.volumes[ref.id] ?? 0, "quantidade"))
    const secoes: ReportSection[] = [
        {
            tipo: "indicadores",
            titulo: "Indicadores da campanha",
            itens: [plain("Clientes", report.kpis.clientes), plain("Contatados", report.kpis.contatados), plain("Não contatados", report.kpis.naoContatados), plain("Convertidos", report.kpis.convertidos), plain("Valor convertido", report.kpis.valor, "moeda"), ...volumes],
        },
        {
            tipo: "indicadores",
            titulo: "Entrega",
            itens: [plain("Público", report.entrega.publico), plain("Enviadas", report.entrega.enviadas), plain("Entregues", report.entrega.entregues), plain("Lidas", report.entrega.lidas), plain("Responderam", report.entrega.responderam)],
        },
        tableSection("Clientes por etapa", [{ rotulo: "Etapa", formato: "texto" }, { rotulo: "Clientes", formato: "numero", totalizar: true }], report.etapas.map((row) => [stageLabel(etapas, row.etapa), row.total])),
        tableSection("Por responsável", [{ rotulo: "Responsável", formato: "texto" }, { rotulo: "Clientes", formato: "numero", totalizar: true }], report.responsaveis.map((row) => [row.nome, row.total])),
        tableSection("Motivos de não contato", [{ rotulo: "Motivo", formato: "texto" }, { rotulo: "Clientes", formato: "numero", totalizar: true }], report.motivos.map((row) => [NOT_CONTACTED_REASON_LABEL[row.motivo] ?? row.motivo, row.total])),
    ]
    const ranking = dto.ranking?.empresa
    if (ranking?.length) {
        // Só vem com `dashboard.ranking`: o arquivo que leva esta tabela passa a exigi-la no download (ZC-89).
        secoes.push({
            ...tableSection(
                "Ranking de vendedores",
                [
                    { rotulo: "Vendedor", formato: "texto" },
                    { rotulo: "Vendas", formato: "numero", totalizar: true },
                    { rotulo: "Oportunidades", formato: "numero", totalizar: true },
                    { rotulo: "Valor", formato: "moeda", totalizar: true },
                ],
                ranking.map((row) => [row.nome, row.vendas, row.oportunidades, row.valor]),
            ),
            exige: "dashboard.ranking",
        })
    }
    if (dto.metas?.length) {
        // Valor e realizado ficam crus (centavos inclusos), com o formato da meta em cada célula: o PDF apresenta como
        // antes e a planilha grava números (ZC-89).
        const goalFormat = (tipo: string): ReportFormat => (tipo === "moeda" ? "moeda" : tipo === "percentual" ? "percentual" : "numero")
        secoes.push({
            ...tableSection(
                "Metas da campanha",
                [{ rotulo: "Meta", formato: "texto" }, { rotulo: "Valor", formato: "texto" }, { rotulo: "Realizado", formato: "texto" }, { rotulo: "Atingido", formato: "percentual" }, { rotulo: "Situação", formato: "texto" }],
                dto.metas.map((goal) => [goal.nome, goal.valor, goal.realizado, pct100(goal.progresso), goal.status ? GOAL_STATUS_LABEL[goal.status] : null]),
            ),
            formatos: dto.metas.map((goal) => [null, goalFormat(goal.tipoValor), goalFormat(goal.tipoValor), null, null]),
        })
    }
    if (dto.agente) {
        const agent = dto.agente
        secoes.push({ tipo: "indicadores", titulo: "Agente Vendedor nesta campanha", itens: [plain("Atendimentos", agent.atendimentos), plain("Passagens", agent.passagens), plain("Cotações", agent.cotacoes), plain("Convertidos", agent.convertidos), plain("Valor convertido", agent.valorConvertido, "moeda")] })
    }
    return {
        secoes,
        titulo: `Relatório da campanha ${dto.campanha.codigo} · ${dto.campanha.nome}`,
        resumo: `Campanha ${dto.campanha.codigo} · ${dto.campanha.nome}: ${report.kpis.clientes} clientes, ${report.kpis.contatados} contatados, ${report.kpis.convertidos} convertidos (${brl(report.kpis.valor)}).`,
    }
}

export function buildSalesAgent(dto: SalesAgentDashboardDto): BuiltReport {
    const t = dto.totais
    return {
        secoes: [
            {
                tipo: "indicadores",
                titulo: "Indicadores do período",
                itens: [
                    fromIndicator("Atendimentos", t.atendimentos, "numero"),
                    fromIndicator("Passagens", t.passagens, "numero"),
                    fromIndicator("% com cotação", t.taxaCotacao, "percentual"),
                    fromIndicator("% de conversão", t.taxaConversao, "percentual"),
                    fromIndicator("Duração média", t.duracaoMediaMin, "minutos"),
                    fromIndicator("Valor convertido", t.valorConvertido, "moeda"),
                ],
            },
            tableSection("Funil do agente", [{ rotulo: "Etapa", formato: "texto" }, { rotulo: "Total", formato: "numero" }, { rotulo: "% sobre a anterior", formato: "percentual" }], dto.funil.etapas.map((step) => [step.label, step.valor, step.pctAnterior])),
            tableSection("Motivos de repasse", [{ rotulo: "Motivo", formato: "texto" }, { rotulo: "Total", formato: "numero", totalizar: true }, { rotulo: "%", formato: "percentual" }], dto.motivos.map((row) => [row.label, row.total, row.pct])),
            tableSection(
                "Por segmento",
                [{ rotulo: "Segmento", formato: "texto" }, { rotulo: "Atendimentos", formato: "numero", totalizar: true }, { rotulo: "% com cotação", formato: "percentual" }, { rotulo: "% de conversão", formato: "percentual" }],
                dto.segmentos.map((row) => [SEGMENT_LABELS[row.segmento] ?? row.segmento, row.atendimentos, row.taxaCotacao, row.taxaConversao]),
            ),
            tableSection(
                "Por filial",
                [
                    { rotulo: "Filial", formato: "texto" },
                    { rotulo: "Atendimentos", formato: "numero", totalizar: true },
                    { rotulo: "Passagens", formato: "numero", totalizar: true },
                    { rotulo: "% com cotação", formato: "percentual" },
                    { rotulo: "% de conversão", formato: "percentual" },
                    { rotulo: "Valor convertido", formato: "moeda", totalizar: true },
                ],
                dto.filiais.map((row) => [row.nome, row.atendimentos, row.passagens, row.taxaCotacao, row.taxaConversao, row.valorConvertido]),
            ),
        ],
        resumo: `${t.atendimentos?.valor ?? 0} atendimentos do agente no período, com ${brl(t.valorConvertido?.valor ?? 0)} convertidos.`,
    }
}
