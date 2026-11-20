import { EmptyState } from "@/components/zaturno/empty-state"

/** Pessoa sem nenhum curso liberado: o Aprender continua abrindo, só mostra este aviso no lugar dos cursos. */
export function StudentEmptyState() {
    return (
        <EmptyState
            icon="info"
            headingLevel={2}
            title="Nenhum curso disponível para o seu perfil"
            description="Fale com o administrador do Zaturno para liberar os cursos."
        />
    )
}
