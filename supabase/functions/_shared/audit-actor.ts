// الفاعل في السجل الأمني: الدوال اللي بتكتب بمفتاح الخدمة لازم تمرّر مين اللي طلب العملية.
// التريجر بيقرا الهيدرين دول لما مفيش JWT، فالصف بيتسجل باسم صاحبه بدل «النظام».
//
// «النظام» لازم تبقى حقيقة مش مخبأ لعدم المعرفة: لو الدالة مش عارفة الفاعل،
// auditActorHeaders بترمي — ومفيش كتابة بتحصل.

export const AUDIT_ACTOR_ID_HEADER = 'x-manzil-actor-id'
export const AUDIT_ACTOR_NAME_HEADER = 'x-manzil-actor-name'

export function auditActorHeaders(
  actorId: string | null | undefined,
  actorName?: string | null,
): Record<string, string> {
  const id = typeof actorId === 'string' ? actorId.trim() : ''
  if (!id) throw new Error('audit_actor_required')
  const headers: Record<string, string> = { [AUDIT_ACTOR_ID_HEADER]: id }
  const name = typeof actorName === 'string' ? actorName.trim().slice(0, 120) : ''
  if (name) headers[AUDIT_ACTOR_NAME_HEADER] = name
  return headers
}
