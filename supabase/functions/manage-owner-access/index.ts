import { fetchBackend, getPepper, resetOwnerPin } from '../_shared/owner-credentials.ts'

import { createClient } from 'npm:@supabase/supabase-js@2'

import { auditActorHeaders } from '../_shared/audit-actor.ts'

const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
  const digits = raw.replace(/[^0-9]/g, '')
  let normalized: string

  if (raw.startsWith('00') && digits.length > 2) normalized = `+${digits.slice(2)}`
  else if (digits.length === 11 && digits.startsWith('01')) normalized = `+20${digits.slice(1)}`
  else if (digits.length === 10 && digits.startsWith('1')) normalized = `+20${digits}`
  else if (digits.length === 12 && digits.startsWith('20')) normalized = `+${digits}`
  else if (raw.startsWith('+')) normalized = `+${digits}`
  else return null

  const normalizedDigits = normalized.slice(1)
  if (normalizedDigits.length < 8 || normalizedDigits.length > 15 || normalizedDigits.startsWith('0')) return null
  return normalized
}

function authEmailForPhone(phone: string): string {
  return `${phone.slice(1)}@phone-login.manzil.invalid`
}

function generateTemporaryPin(): string {
  const random = new Uint32Array(1)
  crypto.getRandomValues(random)
  return String(10000000 + (random[0] % 90000000))
}

function isUuid(value: string): boolean {
  return value.length === 36 && value[8] === '-' && value[13] === '-' && value[18] === '-' && value[23] === '-' && /^[0-9a-f-]{36}$/i.test(value)
}

function randomAuthPassword(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
}

export async function handleRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token) return json(401, { error: 'unauthorized' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return json(500, { error: 'server_configuration_error' })
  }

  const callerClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token)
  if (callerError || !callerData.user) return json(401, { error: 'unauthorized' })

  const auditActorName = ((callerData.user.user_metadata as Record<string, unknown> | undefined)?.full_name || '') as string
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: auditActorHeaders(callerData.user.id, auditActorName) },
  })

  let payload: { resident_id?: unknown; action?: unknown; user_id?: unknown }
  try {
    payload = await request.json()
  } catch {
    return json(400, { error: 'invalid_request' })
  }
  const action = typeof payload.action === 'string' ? payload.action.trim() : ''
  // Explicit opt-in: the apartment moved to a different person, so the previous
  // owner account must be detached instead of reused for the new phone.
  const changeOwner = action === 'change_owner'

  // The resident id is validated before any lookup so a malformed request never
  // costs a query; the release action has no resident id at all.
  const residentId = typeof payload.resident_id === 'string' ? payload.resident_id : ''
  if (action !== 'release_owner_account' && !isUuid(residentId)) {
    return json(400, { error: 'invalid_resident' })
  }

  const { data: membership, error: membershipError } = await admin
    .from('building_members')
    .select('building_id')
    .eq('user_id', callerData.user.id)
    .eq('role', 'manager')
    .limit(1)
    .maybeSingle()
  if (membershipError || !membership) return json(403, { error: 'manager_only' })

  // Deleting an apartment used to leave its owner account behind: the phone stayed
  // taken and the account kept a live login. This action removes that account, but
  // only while it owns nothing else, so it can never touch a working owner.
  const releaseOwnerAccount = async (targetUserId: string): Promise<Response> => {
    if (!isUuid(targetUserId)) return json(400, { error: 'invalid_user' })

    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(targetUserId)
    if (authUserError || !authUser?.user) return json(404, { error: 'account_not_found' })
    if (!authUser.user.email?.endsWith('@phone-login.manzil.invalid')) {
      return json(409, { error: 'account_not_owner_login' })
    }

    const { data: residentLinks, error: residentLinkError } = await admin
      .from('residents')
      .select('id')
      .eq('user_id', targetUserId)
      .limit(1)
    if (residentLinkError) return json(500, { error: 'account_link_lookup_failed' })
    if (residentLinks && residentLinks.length > 0) return json(409, { error: 'account_still_linked' })

    const { data: memberships, error: membershipLookupError } = await admin
      .from('building_members')
      .select('building_id, role')
      .eq('user_id', targetUserId)
    if (membershipLookupError) return json(500, { error: 'account_link_lookup_failed' })
    const otherMemberships = (memberships || []).filter(row =>
      row.building_id !== membership.building_id || row.role !== 'owner'
    )
    if (otherMemberships.length > 0) return json(409, { error: 'account_still_linked' })

    const { error: pushError } = await admin.from('push_subscriptions').delete().eq('user_id', targetUserId)
    if (pushError) {
      console.error('owner_access_release_push_failed', pushError)
      return json(500, { error: 'account_release_failed' })
    }
    const { error: membershipDeleteError } = await admin.from('building_members').delete()
      .eq('building_id', membership.building_id)
      .eq('user_id', targetUserId)
      .eq('role', 'owner')
    if (membershipDeleteError) {
      console.error('owner_access_release_membership_failed', membershipDeleteError)
      return json(500, { error: 'account_release_failed' })
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(targetUserId)
    if (deleteError) {
      console.error('owner_access_release_auth_delete_failed', deleteError)
      return json(500, { error: 'account_release_failed' })
    }
    const { error: profileDeleteError } = await admin.from('profiles').delete().eq('id', targetUserId)
    if (profileDeleteError) console.error('owner_access_release_profile_delete_failed', profileDeleteError)

    const { error: auditError } = await admin.from('audit_logs').insert({
      building_id: membership.building_id,
      action: 'حذف حساب مالك',
      details: 'حساب مالك بلا شقة بعد حذف الشقة',
      actor_id: callerData.user.id,
    })
    if (auditError) console.error('owner_access_release_audit_failed', auditError)

    return json(200, { ok: true, released: true })
  }

  if (action === 'release_owner_account') {
    return await releaseOwnerAccount(typeof payload.user_id === 'string' ? payload.user_id : '')
  }

  const { data: resident, error: residentError } = await admin
    .from('residents')
    .select('id, building_id, user_id, name, apartment_number, phone')
    .eq('id', residentId)
    .eq('building_id', membership.building_id)
    .single()
  if (residentError || !resident) return json(404, { error: 'resident_not_found' })

  const phone = normalizePhone(resident.phone)
  if (!phone) return json(400, { error: 'invalid_phone' })
  const loginEmail = authEmailForPhone(phone)

  // ربط شقة تانية بحساب مالك موجود: شخص واحد، رقم واحد، وحسابات الشقق منفصلة.
  // مفيش إنشاء حساب ومفيش إعادة تعيين PIN ومفيش لمس لبيانات الدخول: الشقة الجديدة
  // بتتضاف للحساب اللي المالك بيدخل بيه أصلاً، وكل شقة تفضل حسابها لوحدها.
  const linkExistingOwner = async (): Promise<Response> => {
    const { data: profile, error: profileLookupError } = await admin
      .from('profiles')
      .select('id')
      .eq('phone', phone)
      .limit(1)
      .maybeSingle()
    if (profileLookupError) return json(500, { error: 'profile_lookup_failed' })
    // مفيش حساب بالرقم ده: ده إنشاء حساب جديد مش ربط، ومساره «إنشاء حساب المالك».
    if (!profile) return json(409, { error: 'phone_not_registered' })
    const targetUserId = String(profile.id)

    // نفس الحساب مربوط بالشقة دي أصلاً: العملية ناجحة ومفيش أي كتابة.
    if (resident.user_id === targetUserId) {
      return json(200, { ok: true, linked: false, already_linked: true, phone })
    }
    // الشقة ليها مالك تاني: تغيير الملكية مسار منفصل ومقصود، مش ربط.
    if (resident.user_id) return json(409, { error: 'resident_has_other_owner' })

    // نفس حراسة الإنشاء: الحساب ده لازم يكون حساب دخول مالك، ومش حامل دور تاني
    // في أي مبنى، وإلا كان ربط شقة بيه تصعيد صلاحيات.
    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(targetUserId)
    if (authUserError || !authUser?.user) return json(404, { error: 'account_not_found' })
    if (!authUser.user.email?.endsWith('@phone-login.manzil.invalid')) {
      return json(409, { error: 'account_not_owner_login' })
    }
    const { data: otherRoles, error: otherRolesError } = await admin
      .from('building_members')
      .select('building_id')
      .eq('user_id', targetUserId)
      .neq('role', 'owner')
      .limit(1)
    if (otherRolesError) return json(500, { error: 'membership_lookup_failed' })
    if (otherRoles && otherRoles.length > 0) return json(409, { error: 'account_has_conflicting_role' })

    // الحساب لازم يكون مالك شقة بالفعل. لو مش مربوط بأي شقة فده إنشاء مش ربط.
    const { data: otherUnits, error: otherUnitsError } = await admin
      .from('residents')
      .select('id, apartment_number')
      .eq('user_id', targetUserId)
      .neq('id', resident.id)
      .limit(5)
    if (otherUnitsError) return json(500, { error: 'account_link_lookup_failed' })
    if (!otherUnits || otherUnits.length === 0) return json(409, { error: 'no_existing_unit' })

    const residentSnapshot = { user_id: resident.user_id, phone: resident.phone }
    const { error: residentUpdateError } = await admin.from('residents').update({
      user_id: targetUserId,
      phone,
    }).eq('id', resident.id).eq('building_id', membership.building_id)
    if (residentUpdateError) {
      console.error('owner_link_resident_failed', residentUpdateError)
      return json(500, { error: 'link_failed' })
    }

    const { error: linkMembershipError } = await admin.from('building_members').upsert({
      building_id: membership.building_id,
      user_id: targetUserId,
      role: 'owner',
    })
    if (linkMembershipError) {
      console.error('owner_link_membership_failed', linkMembershipError)
      const { error: restoreError } = await admin.from('residents').update(residentSnapshot)
        .eq('id', resident.id).eq('building_id', membership.building_id)
      if (restoreError) {
        console.error('owner_link_compensation_failed', restoreError)
        return json(500, { error: 'provisioning_compensation_failed' })
      }
      return json(500, { error: 'link_failed' })
    }

    // صف audit لكل ربط: «شخصين بيشاركوا رقم واحد» لازم تبقى قرار واعي ومكتوب،
    // مش حادثة مفيش لها أثر.
    const unitLabel = otherUnits
      .map(row => String(row.apartment_number || '').trim())
      .filter(Boolean)
      .join('، ')
    const { error: linkAuditError } = await admin.from('audit_logs').insert({
      building_id: membership.building_id,
      action: 'ربط شقة بحساب مالك',
      details: `${resident.name} - شقة ${resident.apartment_number} · الحساب مرتبط بشقة ${unitLabel || '—'}`,
      actor_id: callerData.user.id,
    })
    if (linkAuditError) console.error('owner_link_audit_failed', linkAuditError)

    return json(200, {
      ok: true,
      linked: true,
      phone,
      units: otherUnits.length + 1,
    })
  }

  if (action === 'link_existing_owner') return await linkExistingOwner()

  const { data: existingProfile, error: profileLookupError } = await admin
    .from('profiles')
    .select('*')
    .eq('phone', phone)
    .limit(1)
    .maybeSingle()
  if (profileLookupError) return json(500, { error: 'profile_lookup_failed' })

  // A change of owner must never reuse the previous owner's account: that account
  // carries the old person's notifications, push subscriptions and history.
  const previousOwnerUserId = changeOwner ? (resident.user_id as string | null) : null
  const effectiveResidentUserId = changeOwner ? null : (resident.user_id as string | null)
  let ownerUserId = effectiveResidentUserId
  let createdNewUser = false
  if (existingProfile && existingProfile.id !== effectiveResidentUserId) {
    // Never replace an account already linked to this apartment.
    if (ownerUserId) return json(409, { error: 'phone_already_linked' })

    // A prior failed attempt can leave an auth/profile account with no links.
    // Reuse that account only if it is not attached to any resident or building.
    const { data: linkedResident, error: residentLinkLookupError } = await admin
      .from('residents')
      .select('id')
      .eq('user_id', existingProfile.id)
      .limit(1)
      .maybeSingle()
    const { data: existingMembership, error: membershipLookupError } = await admin
      .from('building_members')
      .select('user_id')
      .eq('user_id', existingProfile.id)
      .limit(1)
      .maybeSingle()
    if (residentLinkLookupError || membershipLookupError) {
      return json(500, { error: 'profile_link_lookup_failed' })
    }
    if (linkedResident || existingMembership) {
      return json(409, { error: 'phone_already_linked' })
    }
    ownerUserId = existingProfile.id
  }

  const pepper = getPepper()
  if (!pepper && ownerUserId) {
    // A stored hash is authoritative; without the pepper a reset would leave it stale.
    try {
      const existing = await fetchBackend(supabaseUrl, serviceRoleKey, publishableKey).getCredential(ownerUserId)
      if (existing !== null && existing !== undefined) {
        return json(503, { error: 'owner_credentials_unavailable' })
      }
    } catch (error) {
      console.error('owner_access_credential_lookup_failed', error)
      return json(503, { error: 'owner_credentials_unavailable' })
    }
  }
  const temporaryPin = generateTemporaryPin()

  if (ownerUserId) {
    // Keep the existing credentials unchanged until all database links succeed.
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: loginEmail,
      email_confirm: true,
      // With server-side credentials the Auth password is never the typed PIN.
      password: pepper ? randomAuthPassword() : temporaryPin,
      user_metadata: { full_name: resident.name, phone },
    })
    if (error || !data.user) return json(409, { error: 'phone_account_create_failed' })
    ownerUserId = data.user.id
    createdNewUser = true
  }

  const { data: previousMembership, error: previousMembershipError } = await admin
    .from('building_members')
    .select('building_id, user_id, role')
    .eq('building_id', membership.building_id)
    .eq('user_id', ownerUserId)
    .maybeSingle()
  if (previousMembershipError) {
    if (createdNewUser && ownerUserId) {
      const { error } = await admin.auth.admin.deleteUser(ownerUserId)
      if (error) return json(500, { error: 'provisioning_compensation_failed' })
    }
    return json(500, { error: 'membership_snapshot_failed' })
  }
  if (previousMembership && previousMembership.role !== 'owner') {
    if (createdNewUser && ownerUserId) {
      const { error } = await admin.auth.admin.deleteUser(ownerUserId)
      if (error) return json(500, { error: 'provisioning_compensation_failed' })
    }
    return json(409, { error: 'account_has_conflicting_role' })
  }

  // Audit F1: an account this function may reset must be an owner-login
  // account and nothing else. A manager who managed to link another
  // person's account to a resident must not gain control of it here.
  if (!createdNewUser && ownerUserId) {
    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(ownerUserId)
    if (authUserError || !authUser?.user) return json(500, { error: 'account_lookup_failed' })
    if (!authUser.user.email?.endsWith('@phone-login.manzil.invalid')) {
      return json(409, { error: 'account_not_owner_login' })
    }
    const { data: otherRoles, error: otherRolesError } = await admin
      .from('building_members')
      .select('building_id')
      .eq('user_id', ownerUserId)
      .neq('role', 'owner')
      .limit(1)
    if (otherRolesError) return json(500, { error: 'membership_lookup_failed' })
    if (otherRoles && otherRoles.length > 0) {
      return json(409, { error: 'account_has_conflicting_role' })
    }
  }

  const { data: profileSnapshot, error: profileSnapshotError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', ownerUserId)
    .maybeSingle()
  if (profileSnapshotError || !profileSnapshot) {
    if (createdNewUser && ownerUserId) {
      const { error } = await admin.auth.admin.deleteUser(ownerUserId)
      if (error) return json(500, { error: 'provisioning_compensation_failed' })
    }
    return json(500, { error: 'profile_snapshot_failed' })
  }

  const residentSnapshot = { user_id: resident.user_id, phone: resident.phone }
  // Captured for the compensation closure: TS drops outer null-narrowing inside nested functions.
  const linkedResidentId = resident.id
  const linkedBuildingId = membership.building_id
  let profileWriteAttempted = false
  let membershipWriteAttempted = false
  let residentLinkAttempted = false
  let previousOwnerReleased = false
  let auditId: string | null = null

  async function compensateProvisioning(): Promise<boolean> {
    let restored = true
    if (auditId) {
      const { error } = await admin.from('audit_logs').delete().eq('id', auditId)
      if (error) {
        restored = false
        console.error('owner_access_compensation_audit_failed', error)
      }
    }

    if (createdNewUser && ownerUserId) {
      const { error } = await admin.auth.admin.deleteUser(ownerUserId)
      if (error) {
        console.error('owner_access_compensation_auth_delete_failed', error)
        return false
      }
      if (residentLinkAttempted) {
        const { error: residentRestoreError } = await admin.from('residents').update({
          user_id: residentSnapshot.user_id,
          phone: residentSnapshot.phone,
        }).eq('id', linkedResidentId).eq('building_id', linkedBuildingId)
        if (residentRestoreError) {
          console.error('owner_access_compensation_new_user_resident_failed', residentRestoreError)
          restored = false
        }
      }
      return restored
    }

    if (residentLinkAttempted) {
      const { error } = await admin.from('residents').update({
        user_id: residentSnapshot.user_id,
        phone: residentSnapshot.phone,
      }).eq('id', linkedResidentId).eq('building_id', linkedBuildingId)
      if (error) {
        restored = false
        console.error('owner_access_compensation_resident_failed', error)
      }
    }

    if (membershipWriteAttempted) {
      if (previousMembership) {
        const { error } = await admin.from('building_members').upsert(previousMembership)
        if (error) {
          restored = false
          console.error('owner_access_compensation_membership_failed', error)
        }
      } else {
        const { error } = await admin.from('building_members').delete()
          .eq('building_id', linkedBuildingId)
          .eq('user_id', ownerUserId)
        if (error) {
          restored = false
          console.error('owner_access_compensation_membership_delete_failed', error)
        }
      }
    }

    if (previousOwnerReleased && previousOwnerUserId) {
      // The previous owner's push subscriptions cannot be restored; they come back
      // the next time that owner opens the portal. The membership row must not stay lost.
      const { error } = await admin.from('building_members').upsert({
        building_id: linkedBuildingId,
        user_id: previousOwnerUserId,
        role: 'owner',
      })
      if (error) {
        restored = false
        console.error('owner_access_compensation_previous_owner_failed', error)
      }
    }

    if (profileWriteAttempted) {
      const { error } = await admin.from('profiles').upsert(profileSnapshot)
      if (error) {
        restored = false
        console.error('owner_access_compensation_profile_failed', error)
      }
    }
    return restored
  }

  const failWithCompensation = async (error: string, status = 500) => {
    const restored = await compensateProvisioning()
    return json(restored ? status : 500, {
      error: restored ? error : 'provisioning_compensation_failed',
    })
  }

  profileWriteAttempted = true
  const { error: upsertProfileError } = await admin.from('profiles').upsert({
    id: ownerUserId,
    full_name: resident.name,
    phone,
    must_change_pin: true,
    // Manager-provisioned owner accounts are active immediately: every new
    // auth signup starts frozen (manager self-registration activation), and
    // an owner account must never land in that state.
    status: 'active',
  })
  if (upsertProfileError) return await failWithCompensation('profile_save_failed')

  membershipWriteAttempted = true
  const { error: membershipUpsertError } = await admin.from('building_members').upsert({
    building_id: membership.building_id,
    user_id: ownerUserId,
    role: 'owner',
  })
  if (membershipUpsertError) return await failWithCompensation('membership_save_failed')

  residentLinkAttempted = true
  const { data: linkedResident, error: residentUpdateError } = await admin.from('residents').update({
    user_id: ownerUserId,
    phone,
  }).eq('id', resident.id).eq('building_id', membership.building_id)
    .select('id')
    .maybeSingle()
  if (residentUpdateError || !linkedResident) return await failWithCompensation('resident_link_failed')

  const { data: auditEntry, error: auditError } = await admin.from('audit_logs').insert({
    building_id: membership.building_id,
    action: 'إصدار PIN مالك',
    details: `${resident.name} - شقة ${resident.apartment_number}${changeOwner ? ' · تغيير مالك' : ''}`,
    actor_id: callerData.user.id,
  }).select('id').single()
  if (auditError || !auditEntry) return await failWithCompensation('audit_log_save_failed')
  auditId = auditEntry.id

  if (previousOwnerUserId) {
    // Detach the previous owner from this apartment: drop its push subscriptions and
    // its membership here, so nothing about the new owner reaches the old person.
    // The account itself is kept when it still owns another apartment in this building.
    const { data: otherApartments, error: otherApartmentsError } = await admin
      .from('residents')
      .select('id')
      .eq('user_id', previousOwnerUserId)
      .eq('building_id', membership.building_id)
      .neq('id', resident.id)
      .limit(1)
    if (otherApartmentsError) {
      console.error('owner_access_previous_owner_lookup_failed', otherApartmentsError)
      return await failWithCompensation('previous_owner_release_failed')
    }
    if (!otherApartments || otherApartments.length === 0) {
      previousOwnerReleased = true
      const { error: pushError } = await admin.from('push_subscriptions').delete().eq('user_id', previousOwnerUserId)
      if (pushError) {
        console.error('owner_access_previous_owner_push_failed', pushError)
        return await failWithCompensation('previous_owner_release_failed')
      }
      const { error: previousMembershipDeleteError } = await admin.from('building_members').delete()
        .eq('building_id', membership.building_id)
        .eq('user_id', previousOwnerUserId)
        .eq('role', 'owner')
      if (previousMembershipDeleteError) {
        console.error('owner_access_previous_owner_membership_failed', previousMembershipDeleteError)
        return await failWithCompensation('previous_owner_release_failed')
      }
    }
  }

  // Server-side PIN: one atomic commit writes the new hash (version + 1) and closes
  // the first-login gate. That commit is the success boundary. The Auth password
  // sync is best-effort: a failure never hides the temporary PIN, because the
  // owner's first login repairs the Auth password from the committed hash.
  if (pepper && ownerUserId) {
    const reset = await resetOwnerPin(
      fetchBackend(supabaseUrl, serviceRoleKey, publishableKey, { id: callerData.user.id, name: auditActorName }),
      { userId: ownerUserId, tempPin: temporaryPin, pepper },
    )
    if (reset.kind !== 'ok') {
      console.error('owner_access_credential_write_failed', reset.reason)
      return json(503, { error: 'auth_update_status_unknown' })
    }
    if (!reset.authSynced) console.error('owner_access_auth_password_sync_pending (login will heal)')
  }
  // Owner login resolves the account by the phone number on the apartment, so a phone
  // change is only real once the Auth email follows it. That failure must be reported.
  const phoneChanged = normalizePhone(residentSnapshot.phone) !== phone
  if ((!createdNewUser || pepper) && ownerUserId) {
    const { error } = await admin.auth.admin.updateUserById(ownerUserId, {
      email: loginEmail,
      email_confirm: true,
      ...(pepper ? {} : { password: temporaryPin }),
      user_metadata: { full_name: resident.name, phone },
    })
    if (error) {
      console.error('owner_access_auth_update_status_unknown', error)
      // Without the pepper the Auth password is the temporary PIN. With it the credential
      // is committed and login heals the hash, but the login email still has to move.
      if (!pepper || phoneChanged) return json(503, { error: 'auth_update_status_unknown' })
    }
  }

  return json(200, {
    ok: true,
    phone,
    temporary_pin: temporaryPin,
    first_login_pin_change_required: true,
    previous_owner_detached: previousOwnerReleased,
  })
}

if (import.meta.main) {
  Deno.serve(handleRequest)
}
