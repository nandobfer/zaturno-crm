import { Markdown } from "@/components/crm/markdown"
import type { LegalVersionDto } from "../types"
import { formatLegalDate } from "../utils/format"
import { PublicDocumentShell } from "./PublicDocumentShell"

/**
 * Página pública (sem sessão) de `/termos` e `/privacidade` (ZC-9): sempre a versão vigente, no clima escuro da
 * plataforma, como a página de apresentação. Sem versão publicada, avisa que o documento ainda não foi publicado.
 */
export function PublicLegalPage({ title, legal, pick }: { title: string; legal: LegalVersionDto | null; pick: "termosDeUso" | "politicaPrivacidade" }) {
    return (
        <PublicDocumentShell title={title} subtitle={legal ? `Versão ${legal.versao}, publicada em ${formatLegalDate(legal.publicadoEm)}.` : undefined}>
            {legal ? <Markdown>{legal[pick]}</Markdown> : <p className="text-body text-subtle">Documento ainda não publicado.</p>}
        </PublicDocumentShell>
    )
}
