"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { EntitySourceDto, SourceChoice } from "@/features/data-sources/types"
import { useChangeEntitySource } from "../../hooks/useDataSources"

/** "os clientes", "os produtos", "as ofertas". */
const article = (row: EntitySourceDto) => (row.entidade === "ofertas" ? "as" : "os")
const KEY: Record<EntitySourceDto["entidade"], string> = { clientes: "documento", produtos: "SKU", ofertas: "código", estoque: "produto e filial", historicoCompras: "cliente, produto, filial e mês" }

/** Histórico de compras (issue #125): sem fonte, filtro de compra e Demanda prevista ficam indisponíveis. */
function purchasesConsequence(current: SourceChoice, next: SourceChoice): string {
    const leaving = current === "manual" ? "" : " O histórico da fonte anterior fica guardado, mas deixa de valer."
    if (next === "manual") return `O filtro "Compra de produtos" e a Demanda prevista da campanha ficam indisponíveis.${leaving}`
    if (next === "planilha") return `O histórico passa a ser importado por planilha (total mensal por cliente, produto e filial), nesta tela.${leaving}`
    return `O sistema da empresa passa a enviar o histórico pela API de entrada (token com "Histórico de compras" em Pode enviar).${leaving}`
}

/** Estoque (issue #116): sem fonte, a empresa não usa estoque. */
function stockConsequence(current: SourceChoice, next: SourceChoice): string {
    if (next === "manual") return "O estoque deixa de aparecer em todas as telas e o Agente Atendente volta a não falar de estoque. Os saldos gravados ficam guardados."
    const leaving = current === "api" ? " A API de entrada deixa de receber o estoque desta empresa." : current === "planilha" ? " A importação por planilha fica indisponível." : ""
    if (next === "planilha") return `O estoque passa a ser importado por planilha, na tela Estoque.${leaving}`
    return `O sistema da empresa passa a enviar o estoque pela API de entrada (token com "Estoque" em Pode enviar).${leaving}`
}

/** O que acontece ao trocar a fonte, dito antes de confirmar (ação crítica: dados da empresa). */
function consequence(row: EntitySourceDto, next: SourceChoice): string | null {
    const current = row.fonte?.conector ?? "manual"
    if (next === current) return null
    if (row.entidade === "estoque") return stockConsequence(current, next)
    if (row.entidade === "historicoCompras") return purchasesConsequence(current, next)
    const nome = row.rotulo.toLowerCase()
    const art = article(row)
    const Art = art === "os" ? "Os" : "As"
    const o = art === "os" ? "o" : "a"
    if (next === "manual") {
        // Só clientes contam o que veio da fonte (vínculo `externo`); produtos e ofertas nunca travam.
        if (current === "api") return `${Art} ${nome} recebid${o}s pela API de entrada continuam no CRM${row.entidade === "clientes" ? " e passam a ser editáveis" : ""}; a API deixa de receber ${nome} desta empresa.`
        return `${Art} ${row.daFonte.toLocaleString("pt-BR")} ${nome} que vieram do ${row.fonte?.nome} continuam no CRM e passam a ser editáveis; a fonte deixa de atualizá-l${o}s.`
    }
    if (next === "api") {
        return `O sistema da empresa passa a enviar ${art} ${nome} pela API de entrada; ${art} já cadastrad${o}s com o mesmo ${KEY[row.entidade]} são adotad${o}s.` +
            (row.entidade === "clientes" ? " Os campos que vêm da API ficam travados." : ` ${Art} ${nome} continuam editáveis no CRM.`)
    }
    const rotulo = row.opcoes.find((option) => option.valor === next)?.rotulo ?? next
    return `A próxima sincronização traz ${art} ${nome} do ${rotulo}. Registros já cadastrados com o mesmo ${KEY[row.entidade]} são adotados e os campos que vêm do ${rotulo} ficam travados.`
}

/** Troca da fonte dona de uma entidade, com as opções indisponíveis explicadas e confirmação. */
export function ChangeSourceDialog({ row, open, onOpenChange }: { row: EntitySourceDto | null; open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>{row ? (row.entidade === "historicoCompras" ? "De onde vem o histórico de compras" : `De onde vêm ${article(row)} ${row.rotulo.toLowerCase()}`) : "Fonte dos dados"}</DialogTitle>
                    <DialogDescription>
                        {row?.entidade === "estoque"
                            ? "O estoque tem uma fonte só: a planilha ou a API de entrada. Sem fonte, a empresa não usa estoque."
                            : row?.entidade === "historicoCompras"
                              ? "O histórico de compras tem uma fonte só: a planilha ou a API de entrada. Ele alimenta a Demanda prevista e o filtro “Compra de produtos” das campanhas."
                              : "Cada tipo de dado tem uma fonte só. O cadastro manual e a planilha continuam funcionando junto com a fonte."}
                    </DialogDescription>
                </DialogHeader>
                {/* Monta a cada abertura: o estado nasce da fonte atual. */}
                {row && <ChangeSourceForm row={row} onClose={() => onOpenChange(false)} />}
            </DialogContent>
        </Dialog>
    )
}

function ChangeSourceForm({ row, onClose }: { row: EntitySourceDto; onClose: () => void }) {
    const change = useChangeEntitySource()
    const [choice, setChoice] = useState<SourceChoice>(row.fonte?.conector ?? "manual")
    const unavailable = row.opcoes.filter((option) => !option.disponivel && option.motivo)
    const warning = consequence(row, choice)

    const confirm = async () => {
        const ok = await change.mutateAsync({ entidade: row.entidade, fonte: choice }).catch(() => null)
        if (ok) onClose()
    }

    return (
        <>
            <div className="space-y-3">
                <OptionTabs
                    aria-label="Fonte"
                    options={row.opcoes.map((option) => ({ value: option.valor, label: option.rotulo, disabled: !option.disponivel }))}
                    value={choice}
                    onChange={setChoice}
                    className="w-full"
                />
                {unavailable.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-muted-foreground">
                        {unavailable.map((option) => (
                            <li key={option.valor}>
                                <span className="font-medium">{option.rotulo}:</span> {option.motivo}
                            </li>
                        ))}
                    </ul>
                )}
                {warning && <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">{warning}</p>}
            </div>
            <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button type="button" disabled={!warning || change.isPending} onClick={() => void confirm()}>
                    {change.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Confirmar troca
                </Button>
            </DialogFooter>
        </>
    )
}
