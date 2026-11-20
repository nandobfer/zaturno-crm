import type { StudentLessonDto } from "../../student-types"

/** "O que você vai aprender": os itens (título e detalhe) cadastrados na aula. */
export function LessonLearnings({ aprendizados }: { aprendizados: StudentLessonDto["aprendizados"] }) {
    const items = aprendizados.filter((item) => item.titulo || item.detalhe)
    if (items.length === 0) return null
    return (
        <section aria-labelledby="aula-aprender" className="space-y-2">
            <h2 id="aula-aprender" className="text-heading-small font-semibold text-default">
                O que você vai aprender
            </h2>
            <ul className="space-y-2">
                {items.map((item, index) => (
                    <li key={index} className="rounded-lg border border-default bg-surface-raised p-3">
                        <p className="text-body font-medium text-default">{item.titulo}</p>
                        {item.detalhe && <p className="text-body text-subtle">{item.detalhe}</p>}
                    </li>
                ))}
            </ul>
        </section>
    )
}
