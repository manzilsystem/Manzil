// @ts-check
function mapSubscriptionRateChange(row) {
    return {
        effectiveMonth: String(row.effective_month).slice(0, 10),
        previousMonthlyAmount: row.previous_monthly_amount == null ? null : Number(row.previous_monthly_amount),
        newMonthlyAmount: Number(row.new_monthly_amount) || 0,
        changeType: row.change_type,
        changedAt: row.changed_at,
        changedBy: row.changed_by || null
    };
}

async function reloadResidentSubscriptionRateHistory(residentId) {
    if (currentUserRole !== 'manager' || !activeBuildingId) return [];
    const { data, error } = await supabaseClient
        .from('resident_subscription_rate_changes')
        .select('effective_month,previous_monthly_amount,new_monthly_amount,change_type,changed_at,changed_by')
        .eq('building_id', activeBuildingId)
        .eq('resident_id', residentId)
        .order('changed_at', { ascending: false });
    if (error) throw error;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) return [];
    resident.subscriptionRateHistory = (data || []).map(mapSubscriptionRateChange);
    return resident.subscriptionRateHistory;
}
