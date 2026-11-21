import Link from "next/link"
import { ZaturnoLogoLink } from "@/components/brand/ZaturnoLogoLink"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"
import { cn } from "@/lib/utils"
import { Markdown } from "@/components/crm/markdown"
import { PRIVACY_PATH, TERMS_PATH } from "../constants"
import type { LegalVersionDto } from "../types"
import { formatLegalDate } from "../utils/format"

const link = "text-body text-brand underline underline-offset-2 hover:opacity-80"

/**
 * Página pública (sem sessão) de `/termos` e `/privacidade` (ZC-9): sempre a versão vigente, no clima escuro da
 * plataforma, como a página de apresentação. Sem versão publicada, avisa que o documento ainda não foi publicado.
 */
export function PublicLegalPage({ title, legal, pick }: { title: string; legal: LegalVersionDto | null; pick: "termosDeUso" | "politicaPrivacidade" }) {
    return (
        <main data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className={cn("min-h-screen w-full bg-surface py-600 text-default", PAGE_GUTTER_X)}>
            <div className="flex w-full flex-col gap-400">
                <ZaturnoLogoLink variant="crm" tone="negative" height={32} linkClassName="self-start" />
                <header className="flex flex-col gap-100">
                    <h1 className="text-heading-xlarge text-default">{title}</h1>
                    {legal && (
                        <p className="text-body text-subtle">
                            Versão {legal.versao}, publicada em {formatLegalDate(legal.publicadoEm)}.
                        </p>
                    )}
                </header>
                <article className="rounded-300 border border-default bg-surface-raised p-300 sm:p-400">
                    {legal ? <Markdown>{legal[pick]}</Markdown> : <p className="text-body text-subtle">Documento ainda não publicado.</p>}
                </article>
                <nav aria-label="Documentos" className="flex flex-wrap gap-300">
                    <Link href={TERMS_PATH} className={link}>
                        Termos de uso
                    </Link>
                    <Link href={PRIVACY_PATH} className={link}>
                        Política de privacidade
                    </Link>
                    <Link href="/" className={link}>
                        Página inicial
                    </Link>
                </nav>
            </div>
        </main>
    )
}
