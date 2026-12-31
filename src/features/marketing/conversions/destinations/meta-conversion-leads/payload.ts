export const validId = (id: unknown): id is string => typeof id === "string" && /^[1-9]\d{14,16}$/.test(id)
const seconds = (d: Date) => Math.floor(d.getTime() / 1000)
export const validTime = (generated: Date, at: Date, now: Date) => seconds(at) > seconds(generated) && at <= now && seconds(at) + 604800 > seconds(now)
/** O único literal numérico interpolado é o identificador decimal validado. */
export function serializeStage(name: string, at: Date, id: string, testCode?: string) {
    if (!validId(id) || !Number.isFinite(at.getTime())) throw new Error("Dados do estágio inválidos")
    const event = { event_name: name, event_time: seconds(at), action_source: "system_generated", custom_data: { event_source: "crm", lead_event_source: "Zaturno CRM" } }
    const test = testCode ? `,"test_event_code":${JSON.stringify(testCode)}` : ""
    return `{"data":[${JSON.stringify(event).slice(0, -1)},"user_data":{"lead_id":${id}}}]${test}}`
}
