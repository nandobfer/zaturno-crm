import { Lozenge } from "@/components/zaturno/lozenge"
import type { CompanyRoleOrigin } from "../types"

const BADGES: Record<CompanyRoleOrigin, { label: string; appearance: "discovery" | "information" | "neutral"; title: string }> = {
    dono: { label: "Do dono", appearance: "discovery", title: "Perfil de referência de quem criou a empresa: só leitura, pode ser dado aos usuários desta empresa" },
    sincronizado: { label: "Sincronizado", appearance: "information", title: "Segue o perfil global de origem até ser editado aqui" },
    empresa: { label: "Da empresa", appearance: "neutral", title: "Perfil desta empresa: mudanças no perfil global não o alteram" },
}

/** Selo da origem do perfil na tela da empresa (ZC-26). */
export function CompanyRoleOriginBadge({ origem }: { origem: CompanyRoleOrigin }) {
    const badge = BADGES[origem]
    return (
        <Lozenge appearance={badge.appearance} title={badge.title}>
            {badge.label}
        </Lozenge>
    )
}
