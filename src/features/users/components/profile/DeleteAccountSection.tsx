import Link from "next/link"
import { Archive, ArrowRight, Mail, Trash2, UserX } from "lucide-react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { guideTarget } from "@/features/guides/catalog/targets"
import { DATA_DELETION_PATH } from "@/features/legal/constants"
import { CONTACT_EMAIL, DATA_DELETION_CONTENT, buildDeletionMailto } from "@/features/legal/data-deletion"
import { cn } from "@/lib/utils"

export const DELETE_ACCOUNT_GUIDE_ID = "perfil.excluir-conta"
const PROFILE_SECURITY_PATH = "/perfil/seguranca"

type Variant = "perfil" | "publica"

interface DeleteAccountSectionProps {
    variant: Variant
    /** E-mail da conta (só no perfil): sempre o usuário real, nunca o do "Visualizar como". */
    email?: string | null
    className?: string
}

const link = "text-body text-link underline underline-offset-2 hover:opacity-80"

function ItemList({ title, icon: Icon, items, tone }: { title: string; icon: typeof Trash2; items: readonly string[]; tone: "danger" | "subtle" }) {
    return (
        <div className="flex flex-col gap-100 rounded-300 border border-default bg-surface-raised p-200">
            <h3 className="flex items-center gap-100 text-heading-xsmall text-default">
                <Icon className={cn("size-4 shrink-0", tone === "danger" ? "text-icon-danger" : "text-subtle")} aria-hidden />
                {title}
            </h3>
            <ul className="flex list-disc flex-col gap-050 pl-300 text-body text-subtle">
                {items.map((item) => (
                    <li key={item}>{item}</li>
                ))}
            </ul>
        </div>
    )
}

function Steps({ variant }: { variant: Variant }) {
    // No perfil a pessoa já está em Segurança: o primeiro passo só vale na página pública.
    const passos = variant === "publica" ? DATA_DELETION_CONTENT.passos : DATA_DELETION_CONTENT.passos.slice(1)
    return (
        <ol className="flex flex-col gap-150" aria-label="Como solicitar a exclusão">
            {passos.map((passo, index) => (
                <li key={passo.titulo} className="flex items-start gap-150">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-bold text-body-small font-semibold text-inverse" aria-hidden>
                        {index + 1}
                    </span>
                    <div className="flex min-w-0 flex-col gap-025">
                        <p className="text-heading-xsmall text-default">{passo.titulo}</p>
                        <p className="text-body text-subtle">
                            {passo.texto}
                            {variant === "publica" && index === 0 && (
                                <>
                                    {" "}
                                    <Link href={PROFILE_SECURITY_PATH} className={link}>
                                        Abrir Meu perfil › Segurança
                                    </Link>
                                </>
                            )}
                        </p>
                    </div>
                </li>
            ))}
        </ol>
    )
}

/**
 * Bloco "Excluir conta" (ZC-80): o mesmo na aba Segurança do Meu perfil e na página pública `/exclusao-de-dados`. Só
 * informa e leva ao pedido por e-mail; nada é apagado pelo app (o atendimento é feito pela equipe do Zaturno).
 */
export function DeleteAccountSection({ variant, email, className }: DeleteAccountSectionProps) {
    const content = DATA_DELETION_CONTENT
    return (
        <section aria-labelledby={`excluir-conta-${variant}`} className={cn("flex flex-col gap-300", className)} {...guideTarget(DELETE_ACCOUNT_GUIDE_ID)}>
            <header className="flex flex-col gap-100">
                <h2 id={`excluir-conta-${variant}`} className="flex items-center gap-100 text-heading-small text-default">
                    <UserX className="size-5 shrink-0 text-icon-danger" aria-hidden />
                    {variant === "perfil" ? content.titulo : "Como excluir a sua conta e os seus dados"}
                </h2>
                <p className="text-body text-subtle">{content.resumo}</p>
            </header>
            <Alert appearance="danger" title="Ação irreversível">
                {content.irreversivel}
            </Alert>
            <div className="grid gap-200 md:grid-cols-2">
                <ItemList title="O que é excluído" icon={Trash2} items={content.excluidos} tone="danger" />
                <ItemList title="O que é preservado" icon={Archive} items={content.preservados} tone="subtle" />
            </div>
            <Steps variant={variant} />
            <p className="text-body text-subtle">{content.dono}</p>
            <div className="flex flex-wrap items-center gap-200">
                <Button asChild appearance="danger" iconBefore={Mail}>
                    <a href={buildDeletionMailto(variant === "perfil" ? email : null)}>Solicitar exclusão por e-mail</a>
                </Button>
                {variant === "perfil" ? (
                    <Link href={DATA_DELETION_PATH} className={cn(link, "inline-flex items-center gap-050")}>
                        Ver instruções completas
                        <ArrowRight className="size-4" aria-hidden />
                    </Link>
                ) : (
                    <p className="text-body text-subtle">
                        Ou escreva para{" "}
                        <a href={`mailto:${CONTACT_EMAIL}`} className={link}>
                            {CONTACT_EMAIL}
                        </a>
                        .
                    </p>
                )}
            </div>
        </section>
    )
}
