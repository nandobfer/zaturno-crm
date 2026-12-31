import { Types } from "mongoose"

/** Autor que não é uma pessoa (rotinas e entradas automáticas) fica sem usuário no histórico; a auditoria guarda quem foi. */
export const personIdOrNull = (value: unknown): unknown => (value && Types.ObjectId.isValid(value as string) ? value : null)
