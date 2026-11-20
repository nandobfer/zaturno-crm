import { ReactNode } from "react"
import { Card } from "@/components/zaturno/card"

interface CadastroTableCardProps {
    children: ReactNode
}

export const CadastroTableCard = ({ children }: CadastroTableCardProps) => {
    return <Card>{children}</Card>
}
