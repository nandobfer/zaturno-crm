import { format } from "date-fns"
import { ptBR } from "date-fns/locale"

/** "21/11/2026 às 14:30". */
export const formatLegalDateTime = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })

/** "21/11/2026". */
export const formatLegalDate = (iso: string) => format(new Date(iso), "dd/MM/yyyy", { locale: ptBR })
