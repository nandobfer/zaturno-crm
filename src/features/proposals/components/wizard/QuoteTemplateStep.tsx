"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { FileText, LayoutTemplate } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/crm/status-badge"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { QuoteCreditAlert } from "@/features/funnel/components/quotes/QuoteCreditAlert"
import type { QuoteCreditDto } from "@/features/funnel/types"
import { quoteLabel } from "@/features/funnel/utils/quote-code"
import type { ProposalWizardState } from "../../hooks/useProposalWizard"
import { brl } from "../../utils/proposal-text"

const OPTION = "flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"

/** Etapa 1 (TEL-004): cotação aberta com itens e modelo da filial do cliente (ou de todas). */
export function QuoteTemplateStep({ wizard, credit }: { wizard: ProposalWizardState; credit: QuoteCreditDto | undefined }) {
    const { form, openQuotes, previous, versao, templates, revalidation } = wizard
    const quoteId = form.watch("quoteId")
    const templateId = form.watch("templateId")
    if (openQuotes.length === 0) {
        return <EmptyState icon={FileText} title="Não há cotação aberta com itens." description="Crie uma cotação para gerar a proposta." />
    }
    const changes = revalidation.data?.revalidar ? revalidation.data.alteracoes.length : 0
    return (
        <div className="space-y-5">
            <section className="space-y-2" aria-labelledby="etapa-cotacao">
                <h3 id="etapa-cotacao" className="text-sm font-semibold">
                    Cotação
                </h3>
                <RadioGroup value={quoteId} onValueChange={(value) => form.setValue("quoteId", value, { shouldValidate: true, shouldDirty: true })} aria-label="Cotação da proposta" className="space-y-1.5">
                    {openQuotes.map((quote) => (
                        <Label key={quote.id} htmlFor={`proposta-cotacao-${quote.id}`} className={OPTION}>
                            <RadioGroupItem value={quote.id} id={`proposta-cotacao-${quote.id}`} />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium">
                                    {quoteLabel(quote)} · {format(new Date(quote.criadaEm), "dd/MM/yyyy", { locale: ptBR })}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                    {quote.itens.length === 1 ? "1 item" : `${quote.itens.length} itens`}
                                    {quote.economia > 0.009 && ` · economia de ${brl(quote.economia)}`}
                                    {quote.ofertasEncerradas > 0 && " · oferta encerrada"}
                                </span>
                                <QuoteCreditAlert alert={credit?.alertas[quote.id]} compact />
                            </span>
                            <strong className="font-mono text-sm">{brl(quote.total)}</strong>
                        </Label>
                    ))}
                </RadioGroup>
                {previous && (
                    <Alert variant="info" className="py-2.5">
                        <AlertDescription className="text-xs">
                            Esta cotação já tem {previous.categoria.artigo} {previous.categoria.titulo.toLowerCase()} nº {previous.numero}. Esta será a versão {versao}, e a anterior fica como substituída.
                            {previous.vencida && changes > 0 && ` A versão atual venceu: ${changes === 1 ? "1 preço será atualizado" : `${changes} preços serão atualizados`} para o valor vigente, com a sua confirmação.`}
                        </AlertDescription>
                    </Alert>
                )}
            </section>
            <section className="space-y-2" aria-labelledby="etapa-modelo">
                <h3 id="etapa-modelo" className="text-sm font-semibold">
                    Modelo de proposta
                </h3>
                {templates.isLoading ? (
                    <Skeleton className="h-14 w-full" />
                ) : templates.isError ? (
                    <ErrorState title="Não foi possível carregar os modelos." onRetry={() => void templates.refetch()} />
                ) : !templates.data?.length ? (
                    <Alert variant="warning">
                        <AlertDescription className="text-xs">Não há modelo de proposta para a filial deste cliente. Peça ao responsável da filial para criar um em Configurações › Vendas.</AlertDescription>
                    </Alert>
                ) : (
                    <RadioGroup value={templateId} onValueChange={wizard.applyTemplate} aria-label="Modelo de proposta" className="space-y-1.5">
                        {templates.data.map((template) => (
                            <Label key={template.id} htmlFor={`proposta-modelo-${template.id}`} className={OPTION}>
                                <RadioGroupItem value={template.id} id={`proposta-modelo-${template.id}`} />
                                <LayoutTemplate className="h-4 w-4 text-muted-foreground" aria-hidden />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium">{template.nome}</span>
                                    <span className="block text-xs text-muted-foreground">{template.categoria.nome}</span>
                                </span>
                                <StatusBadge tone={template.filialId ? "brand" : "neutral"}>{template.filialNome ?? "Todas as filiais"}</StatusBadge>
                            </Label>
                        ))}
                    </RadioGroup>
                )}
            </section>
        </div>
    )
}
