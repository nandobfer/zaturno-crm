"use client"

import { Search } from "@/components/zaturno/search"

/** Busca dos cartões (sem acento, maiúsculas, espaços nem hífens), ao lado do título "Todos os CRMs". */
export function HubSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    return (
        <Search label="Buscar CRM" placeholder="Buscar CRM" value={value} onValueChange={onChange} className="w-full sm:w-72" />
    )
}
