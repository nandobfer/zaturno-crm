import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { EmptyState } from "@/components/zaturno/empty-state"
import { COURSES_LIST_PATH } from "./student-paths"

/**
 * A MESMA página para curso inexistente, não publicado, não liberado e aula de outro curso: nunca diz que o curso
 * existe. Também vale para endereços desconhecidos dentro do Aprender.
 */
export function StudentNotFound() {
    return (
        <EmptyState
            icon="file-search"
            headingLevel={2}
            title="Conteúdo não encontrado"
            description="Não encontramos o que você procurava. Veja os cursos disponíveis."
            action={
                <Button asChild appearance="primary">
                    <Link href={COURSES_LIST_PATH}>Ver cursos</Link>
                </Button>
            }
        />
    )
}
