import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { PUBLIC_HOME_PATH } from "@/lib/auth/paths"

/** `/assinar` com plano ou ciclo inválido (inativo, grátis ou sem preço no ciclo): estado vazio com "Ver planos". */
export function SubscribeInvalidPlan() {
    return (
        <div className="mx-auto w-full max-w-2xl py-6">
            <EmptyState
                icon="file-text"
                title="Este plano não está disponível para assinatura"
                description="O plano pode ter sido desativado ou não ter preço nesta cobrança."
                action={
                    <Button asChild appearance="primary">
                        <Link href={`${PUBLIC_HOME_PATH}#planos`}>Ver planos</Link>
                    </Button>
                }
            />
        </div>
    )
}
