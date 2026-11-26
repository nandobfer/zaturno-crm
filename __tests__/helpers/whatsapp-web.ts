/**
 * Mock de `@/lib/db/models/WhatsAppWebInstance` (ZC-47) para os testes que não tratam do WhatsApp Web: a empresa não tem
 * instâncias, então todo número informado é da Meta (como antes da ZC-47) e nenhuma consulta vai ao banco.
 * Uso: `vi.mock('@/lib/db/models/WhatsAppWebInstance', async () => (await import('../../helpers/whatsapp-web')).noWebInstancesMock())`.
 */
export function noWebInstancesMock(instances: Array<Record<string, unknown>> = []) {
  const chain = (value: unknown) => {
    const query = { lean: async () => value, sort: () => query, select: () => query, limit: () => query }
    return query
  }
  return {
    WhatsAppWebInstance: {
      findOne: () => chain(null),
      find: () => chain(instances),
      findById: () => chain(null),
      countDocuments: async () => 0,
      exists: async () => null,
      updateOne: async () => ({ modifiedCount: 0 }),
    },
    WhatsAppWebSeenEvent: { create: async () => ({}), exists: async () => null },
    WhatsAppWebHistorySync: { findOne: () => chain(null), find: () => chain([]), updateOne: async () => ({ modifiedCount: 0 }) },
  }
}
