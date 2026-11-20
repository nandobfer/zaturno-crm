"use client"

import { Card } from "@/components/ui/card"
import { StatusBadge } from "@/components/crm/status-badge"
import { QuoteItemsTable } from "@/features/funnel/components/quotes/QuoteItemsTable"
import type { ProposalItemDto } from "../types"
import { proposalBlocks, type ProposalVariables } from "../utils/proposal-text"

interface ProposalPreviewProps {
    texto: string
    variaveis: ProposalVariables
    itens: ReadonlyArray<ProposalItemDto>
    total: number
    numero: string | null
    versao: number
    imagemUrl: string | null
    /** Rótulo "Exemplo" (prévia do modelo em Configurações, sobre uma cotação de exemplo). */
    exemplo?: boolean
    /** Título da categoria ("Proposta", "Orçamento"). */
    titulo?: string
}

/**
 * Prévia da proposta na tela: mesma substituição de variáveis do PDF (`proposalBlocks`), então o
 * que o vendedor vê é o que o cliente recebe. Itens com oferta mostram o preço de tabela riscado. A
 * imagem do topo fica no canto superior esquerdo, com altura máxima de 40% da faixa antiga e a
 * proporção original (igual ao PDF).
 */
export function ProposalPreview({ texto, variaveis, itens, total, numero, versao, imagemUrl, exemplo = false, titulo = "Proposta" }: ProposalPreviewProps) {
    const blocks = proposalBlocks(texto, variaveis)
    return (
        <Card className="overflow-hidden" aria-label="Prévia da proposta">
            <div className="space-y-3 p-4 text-sm">
                {imagemUrl && (
                    <div className="aspect-[8/1] w-full" data-testid="proposal-preview-cover">
                        {/* eslint-disable-next-line @next/next/no-img-element -- URL assinada do storage, sem domínio fixo para o next/image */}
                        <img src={imagemUrl} alt="" className="h-full w-auto max-w-full object-contain object-left-top" />
                    </div>
                )}
                <div className="flex items-start justify-between gap-2 border-b-2 border-primary pb-2">
                    <div>
                        <p className="font-semibold">
                            {titulo} nº {numero ?? "a definir"}
                        </p>
                        <p className="text-xs text-muted-foreground">Versão {versao}</p>
                    </div>
                    {exemplo && <StatusBadge tone="info">Exemplo</StatusBadge>}
                </div>
                {blocks.map((block, index) =>
                    block.kind === "items" ? (
                        <QuoteItemsTable key={`itens-${index}`} itens={itens} total={total} />
                    ) : (
                        <p key={`p-${index}`} className="whitespace-pre-line leading-relaxed">
                            {block.lines.join("\n")}
                        </p>
                    ),
                )}
            </div>
        </Card>
    )
}
