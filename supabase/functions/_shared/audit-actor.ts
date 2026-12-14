// الفاعل في السجل الأمني: الدوال اللي بتكتب بمفتاح الخدمة لازم تمرّر مين اللي طلب العملية.
// التريجر بيقرا الهيدرين دول لما مفيش JWT، فالصف بيتسجل باسم صاحبه بدل «النظام».
//
// «النظام» لازم تبقى حقيقة مش مخبأ لعدم المعرفة: لو الدالة مش عارفة الفاعل،
// auditActorHeaders بترمي — ومفيش كتابة بتحصل.

export const AUDIT_ACTOR_ID_HEADER = 'x-manzil-actor-id'
export const AUDIT_ACTOR_NAME_HEADER = 'x-manzil-actor-name'
// الهيدر لازم يبقى ASCII: الأسماء العربية كسرت الطلب (fetch بيرفض قيمة غير ASCII).
// فبنبعت الاسم base64، والتريجر بيفكّه.
export const AUDIT_ACTOR_NAME_B64_HEADER = 'x-manzil-actor-name-b64'

function toBase64(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function auditActorHeaders(
  actorId: string | null | undefined,
  actorName?: string | null,
): Record<string, string> {
  const id = typeof actorId === 'string' ? actorId.trim() : ''
  if (!id) throw new Error('audit_actor_required')
  const headers: Record<string, string> = { [AUDIT_ACTOR_ID_HEADER]: id }
  const name = typeof actorName === 'string' ? actorName.trim().slice(0, 120) : ''
  if (name) headers[AUDIT_ACTOR_NAME_B64_HEADER] = toBase64(name)
  return headers
}
