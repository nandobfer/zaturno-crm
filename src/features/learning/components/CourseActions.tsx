"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ActionMenu } from "@/components/zaturno/action-menu"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { apiErrorMessage } from "@/lib/api"
import { useCourseMutations } from "../hooks/useLearningMutations"
import { useAccessOptions } from "../hooks/useLearningQueries"
import type { CourseDetailDto } from "../types"
import { combinationCounts } from "../utils/access-matrix"
import { canDeleteItem } from "../utils/rules"
import { DeleteBlockedDialog } from "./DeleteBlockedDialog"
import { COURSES_PATH } from "./CourseRow"

type Dialog = "no-company" | "no-role" | "no-combination" | "archive" | "delete" | "blocked" | null

/** Ação principal do curso (muda com o status) e o menu "Mais ações do curso": Arquivar e Excluir. */
export function CourseActions({ course }: { course: CourseDetailDto }) {
    const router = useRouter()
    const { action, remove } = useCourseMutations(course.slug)
    const [dialog, setDialog] = useState<Dialog>(null)
    const noCompany = !course.empresas.todas && course.empresas.ids.length === 0
    const noRole = course.perfis.length === 0
    const { data: options } = useAccessOptions()
    // Empresas e perfis marcados, mas toda combinação bloqueada (ou só perfis inativos): ninguém, além do Administrador, vê. Sem as opções carregadas não dá para saber.
    const noCombination = !noCompany && !noRole && options !== undefined && combinationCounts(options.companies, options.roles, course.empresas, course.perfis, course.excecoes).granted === 0

    async function run(kind: "publish" | "archive" | "restore", message: string) {
        try {
            await action.mutateAsync(kind)
            toast.success(message)
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível concluir a ação."))
        }
    }

    /** Publicar: pede aula publicada e, sem empresas ou sem perfis, confirma antes (uma pergunta por vez). */
    function publish(skip: Dialog = null) {
        if (course.aulasPublicadas === 0) return toast.error("Publique ao menos uma aula antes de publicar o curso.")
        if (noCompany && skip !== "no-company") return setDialog("no-company")
        if (noRole && skip !== "no-role") return setDialog("no-role")
        if (noCombination && skip !== "no-combination") return setDialog("no-combination")
        void run("publish", "Curso publicado. Já aparece no Aprender para os perfis com acesso.")
    }

    const blocked = !canDeleteItem(course.status, course.temProgresso)

    return (
        <div className="flex flex-wrap items-center gap-2">
            {course.status === "rascunho" && (
                <Button appearance="primary" isLoading={action.isPending} onClick={() => publish()}>
                    Publicar
                </Button>
            )}
            {course.status === "publicado" && (
                <Button iconBefore="external-link" asChild>
                    <a href={`/aprender/cursos/${course.slug}`} target="_blank" rel="noopener noreferrer">
                        Ver no Aprender
                    </a>
                </Button>
            )}
            {course.status === "arquivado" && (
                <Button appearance="primary" iconBefore="archive-restore" isLoading={action.isPending} onClick={() => void run("restore", "Curso restaurado como rascunho.")}>
                    Restaurar
                </Button>
            )}
            <ActionMenu
                label="Mais ações do curso"
                items={[
                    ...(course.status !== "arquivado" ? [{ label: "Arquivar", icon: "folder" as const, onSelect: () => setDialog("archive") }, { type: "separator" as const }] : []),
                    { label: "Excluir", icon: "trash-2" as const, isDanger: true, onSelect: () => setDialog(blocked ? "blocked" : "delete") },
                ]}
            />

            <ConfirmDialog
                open={dialog === "no-company"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Publicar sem empresas?"
                description="Nenhuma empresa tem acesso a este curso. Só administradores vão vê-lo."
                confirmLabel="Publicar mesmo assim"
                appearance="primary"
                onConfirm={() => {
                    setDialog(null)
                    publish("no-company")
                }}
            />
            <ConfirmDialog
                open={dialog === "no-role"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Publicar sem perfis?"
                description="Nenhum perfil tem acesso a este curso. Só administradores vão vê-lo."
                confirmLabel="Publicar mesmo assim"
                appearance="primary"
                onConfirm={() => {
                    setDialog(null)
                    publish("no-role")
                }}
            />
            <ConfirmDialog
                open={dialog === "no-combination"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Publicar sem nenhuma combinação liberada?"
                description="Nenhuma combinação de empresa e perfil está liberada. Só administradores vão ver este curso."
                confirmLabel="Publicar mesmo assim"
                appearance="primary"
                onConfirm={() => {
                    setDialog(null)
                    publish("no-combination")
                }}
            />
            <ConfirmDialog
                open={dialog === "archive"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Arquivar curso?"
                description="O curso sai do Aprender. O progresso das pessoas fica guardado e volta se o curso for publicado de novo."
                confirmLabel="Arquivar"
                appearance="primary"
                onConfirm={async () => {
                    await action.mutateAsync("archive")
                    toast.success("Curso arquivado.")
                }}
            />
            <ConfirmDialog
                open={dialog === "delete"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Excluir curso?"
                description={`"${course.titulo}" e as aulas dele serão excluídos. Não dá para desfazer.`}
                confirmLabel="Excluir"
                onConfirm={async () => {
                    await remove.mutateAsync()
                    toast.success("Curso excluído.")
                    router.push(COURSES_PATH)
                }}
            />
            <DeleteBlockedDialog
                open={dialog === "blocked"}
                onOpenChange={(open) => !open && setDialog(null)}
                title="Não dá para excluir este curso"
                description="Este curso já tem pessoas com progresso. Arquive em vez de excluir."
                archiveLabel={course.status === "arquivado" ? undefined : "Arquivar curso"}
                onArchive={() => run("archive", "Curso arquivado.")}
            />
        </div>
    )
}
