"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OfferWindowAlert } from "@/features/funnel/components/quotes/OfferWindowAlert"
import type { ProposalWizardState } from "../../hooks/useProposalWizard"
import { ProposalPreview } from "../ProposalPreview"
import { Field } from "@/components/crm/field"

/**
 * Etapa 2 (TEL-004): o texto começa com o do modelo; validade e condições de pagamento são
 * obrigatórias e valem só para esta proposta. A validade nunca passa do fim da oferta mais próxima
 * dos itens (D3): o aviso oferece atualizar os preços, remover o produto ou ajustar o prazo.
 * Prévia ao vivo com a cotação e o cliente reais.
 */
export function TextConditionsStep({ wizard, onReprice }: { wizard: ProposalWizardState; onReprice: (quoteId: string) => void }) {
    const { form, template, quote, numero, versao, variaveis, validadeAcima, maxDias } = wizard
    const errors = form.formState.errors
    const texto = form.watch("texto")
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-4">
                {quote && (
                    <OfferWindowAlert
                        quote={quote}
                        dias={Number(form.watch("validadeDias")) || null}
                        documento="proposta"
                        serverMessage={wizard.offerMessage}
                        onReprice={() => onReprice(quote.id)}
                        onAdjustDays={(dias) => {
                            wizard.clearOfferMessage()
                            form.setValue("validadeDias", dias, { shouldValidate: true, shouldDirty: true })
                        }}
                    />
                )}
                <Field id="proposta-texto" label="Texto da proposta" error={errors.texto?.message}>
                    <Textarea id="proposta-texto" rows={12} maxLength={5000} aria-invalid={Boolean(errors.texto)} {...form.register("texto")} />
                </Field>
                <div className={FORM_GRID}>
                    <div className="space-y-1.5">
                        <Label htmlFor="proposta-validade">Validade (dias)</Label>
                        <Input
                            id="proposta-validade"
                            type="number"
                            min={1}
                            max={maxDias ?? 365}
                            required
                            aria-required
                            aria-invalid={Boolean(errors.validadeDias) || validadeAcima}
                            {...form.register("validadeDias", { valueAsNumber: true })}
                        />
                        {validadeAcima && maxDias !== null ? (
                            <p className="text-xs text-destructive">
                                A validade máxima é de {maxDias} {maxDias === 1 ? "dia" : "dias"}, pelo fim das ofertas.
                            </p>
                        ) : errors.validadeDias ? (
                            <p className="text-xs text-destructive">{errors.validadeDias.message}</p>
                        ) : (
                            <p className="text-xs text-muted-foreground">{maxDias !== null ? `Até ${maxDias} ${maxDias === 1 ? "dia" : "dias"}, pelo fim das ofertas.` : "De 1 a 365 dias."}</p>
                        )}
                    </div>
                    <Field id="proposta-pagamento" label="Condições de pagamento" error={errors.pagamento?.message}>
                        <Input id="proposta-pagamento" maxLength={300} required aria-required placeholder="Ex.: 30/60/90 dias no boleto" aria-invalid={Boolean(errors.pagamento)} {...form.register("pagamento")} />
                    </Field>
                </div>
            </div>
            <ProposalPreview
                texto={texto ?? ""}
                variaveis={variaveis}
                itens={(quote?.itens ?? []).map((item) => ({ descricao: item.descricao, unidade: item.unidade, quantidade: item.quantidade, precoTabela: item.precoTabela, precoUnitario: item.precoUnitario, subtotal: item.subtotal, ofertaNome: item.ofertaNome }))}
                total={quote?.total ?? 0}
                numero={numero}
                versao={versao}
                imagemUrl={template?.imagemUrl ?? null}
                titulo={template?.categoria.titulo}
            />
        </div>
    )
}
