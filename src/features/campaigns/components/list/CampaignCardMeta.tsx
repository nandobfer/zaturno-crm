import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { CalendarClock, CalendarDays, Tag, Users } from "lucide-react"
import type { ReactNode } from "react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { OFFER_SITUATION_LABEL } from "@/features/offers/constants"
import type { CampaignListItemDto } from "../../types"
import { formatPeriod } from "../../utils/period-format"

const when = (iso: string) => format(new Date(iso), "dd/MM HH:mm", { locale: ptBR })

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
    return (
        <div className="flex min-w-0 items-center gap-2">
            <dt className="flex shrink-0 items-center text-muted-foreground" title={label}>
                {icon}
                <span className="sr-only">{label}</span>
            </dt>
            <dd className="min-w-0 truncate">{children}</dd>
        </div>
    )
}

/** Metadados do card em linhas com ícone (sem caixas): oferta, público, período da campanha e dos envios. */
export function CampaignCardMeta({ campaign }: { campaign: CampaignListItemDto }) {
    const oferta = campaign.oferta
    const periodo = formatPeriod(campaign.periodo)
    return (
        <dl className="space-y-1.5 text-xs">
            <Row icon={<Tag className="h-3.5 w-3.5" aria-hidden />} label="Oferta">
                {campaign.ofertaModo === "nenhuma" ? (
                    <span className="text-muted-foreground">Sem oferta</span>
                ) : campaign.ofertaModo === "produtos" ? (
                    <span className="font-medium text-foreground">
                        {campaign.produtosAvulsos} {campaign.produtosAvulsos === 1 ? "produto avulso" : "produtos avulsos"}
                    </span>
                ) : oferta ? (
                    <>
                        <span className="font-medium text-foreground">{oferta.nome}</span>
                        {oferta.situacao !== "vigente" && <span className="ml-1.5 text-warning">({OFFER_SITUATION_LABEL[oferta.situacao].toLowerCase()})</span>}
                    </>
                ) : (
                    <span className="text-muted-foreground">Sem oferta vinculada</span>
                )}
            </Row>
            <Row icon={<Users className="h-3.5 w-3.5" aria-hidden />} label="Público estimado">
                <AnimatedNumber value={campaign.publicoEstimado.contatos} className="font-mono font-semibold tabular-nums text-foreground" />
                <span className="text-muted-foreground">
                    {" "}
                    contatos · {campaign.publicoEstimado.clientes.toLocaleString("pt-BR")} clientes
                </span>
            </Row>
            <Row icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />} label="Período da campanha">
                {periodo ? <span className="font-mono tabular-nums text-foreground" data-testid="card-period">{periodo}</span> : <span className="text-muted-foreground">Defina o período</span>}
            </Row>
            <Row icon={<CalendarClock className="h-3.5 w-3.5" aria-hidden />} label="Envio das mensagens">
                {campaign.agendaInicio ? (
                    <span className="font-mono tabular-nums text-foreground">
                        {when(campaign.agendaInicio)}
                        <span className="text-muted-foreground"> → </span>
                        {campaign.terminoPrevisto ? when(campaign.terminoPrevisto) : <span className="font-sans text-muted-foreground">término a calcular</span>}
                    </span>
                ) : (
                    <span className="text-muted-foreground">Defina o início</span>
                )}
            </Row>
        </dl>
    )
}
