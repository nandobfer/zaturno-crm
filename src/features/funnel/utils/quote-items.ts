import type { IQuoteItem } from "@/lib/db/models/Quote"

/** Item que conta no valor convertido: só a alternativa recusada na conversão (`aceito: false`) fica de fora. */
export const isAcceptedItem = (item: Pick<IQuoteItem, "aceito">) => item.aceito !== false
