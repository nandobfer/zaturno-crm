import { Icon } from "@/components/zaturno/icons/icon"
import { iconRegistry, type IconName } from "@/components/zaturno/icons/registry"

/** Ícone do curso (registro aprovado do DS); nome desconhecido não desenha nada. */
export function CourseIcon({ name }: { name: string }) {
    if (!(name in iconRegistry)) return null
    return (
        <span className="text-brand" aria-hidden="true">
            <Icon name={name as IconName} size="md" />
        </span>
    )
}
