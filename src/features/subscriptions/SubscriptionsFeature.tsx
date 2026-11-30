import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { SolarIcon } from '../../components/ui/SolarIcon';
import {
  ActionMenu,
  CapacityBar,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
  formatCurrency,
  formatDateShort,
} from '../../components/ui/Primitives';
import type { EnterpriseSubscription, SubscriptionPlan } from '../../types/domain';

export const SubscriptionsFeature: React.FC = () => {
  const { hasPerm, navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<EnterpriseSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring' | 'past_due' | 'suspended'>('all');
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');

  // Detail & Edit Subscription Modals
  const [detailSub, setDetailSub] = useState<EnterpriseSubscription | null>(null);
  const [editSub, setEditSub] = useState<EnterpriseSubscription | null>(null);
  const [editPlanId, setEditPlanId] = useState('');
  const [editCycle, setEditCycle] = useState<'monthly' | 'annual'>('annual');
  const [editStatus, setEditStatus] = useState<'active' | 'past_due' | 'expiring' | 'suspended'>('active');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ plans: SubscriptionPlan[]; subscriptions: EnterpriseSubscription[] }>(
        '/subscriptions'
      );
      setPlans(res.plans);
      setSubscriptions(res.subscriptions);
    } catch (err: any) {
      setError(err?.message || 'Unable to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, dataVersion]);

  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (enterpriseTypeFilter !== 'all' && s.enterpriseType !== enterpriseTypeFilter) return false;
      if (!q) return true;
      return (
        s.enterpriseName.toLowerCase().includes(q) ||
        s.planName.toLowerCase().includes(q) ||
        s.lastInvoiceNumber.toLowerCase().includes(q)
      );
    });
  }, [subscriptions, search, statusFilter, enterpriseTypeFilter]);

  const annualRunRate = useMemo(() => {
    return subscriptions.reduce((sum, s) => {
      if (s.status === 'suspended') return sum;
      return sum + (s.billingCycle === 'annual' ? s.amountUsd : s.amountUsd * 12);
    }, 0);
  }, [subscriptions]);

  const openEditModal = (sub: EnterpriseSubscription) => {
    setEditSub(sub);
    setEditPlanId(sub.planId);
    setEditCycle(sub.billingCycle);
    setEditStatus(sub.status);
  };

  const handleSaveSubscription = async () => {
    if (!editSub) return;
    setSaving(true);
    try {
      await apiRequest(`/subscriptions/${editSub.id}`, {
        method: 'PATCH',
        body: {
          planId: editPlanId,
          billingCycle: editCycle,
          status: editStatus,
        },
      });
      pushToast('success', 'Subscription updated', `Updated billing and entitlements for ${editSub.enterpriseName}.`);
      setEditSub(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Update failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Commercial Governance"
        title="Subscriptions & Billing"
        subtitle="Manage platform plan tiers, capacity entitlements for brands and branches, renewal health, and billing status."
      />

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : (
        <div className="space-y-8">
          {/* Commercial KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface border border-line rounded-2xl p-4">
              <p className="text-xs text-muted">Active Recurring Value (ARR)</p>
              <p className="mt-1 font-editorial text-3xl text-ink tabular-nums">{formatCurrency(annualRunRate)}</p>
            </div>
            <div className="bg-surface border border-line rounded-2xl p-4">
              <p className="text-xs text-muted">Active Subscriptions</p>
              <p className="mt-1 font-editorial text-3xl text-success tabular-nums">
                {subscriptions.filter((s) => s.status === 'active').length}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-2xl p-4">
              <p className="text-xs text-muted">Expiring / Past Due</p>
              <p className="mt-1 font-editorial text-3xl text-warning tabular-nums">
                {subscriptions.filter((s) => s.status === 'expiring' || s.status === 'past_due').length}
              </p>
            </div>
            <div className="bg-surface border border-line rounded-2xl p-4">
              <p className="text-xs text-muted">Suspended Billing</p>
              <p className="mt-1 font-editorial text-3xl text-danger tabular-nums">
                {subscriptions.filter((s) => s.status === 'suspended').length}
              </p>
            </div>
          </div>

          {/* Plan Tiers */}
          <section>
            <h2 className="font-editorial text-2xl text-ink mb-4">Platform Subscription Tiers</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-surface border border-line rounded-2xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-editorial text-2xl text-ink">{plan.name}</h3>
                        <p className="text-xs text-muted mt-0.5">{plan.audience}</p>
                      </div>
                      <span className="text-xs font-medium text-muted tabular-nums">
                        {plan.activeSubscriptions} active
                      </span>
                    </div>

                    <div className="mt-4 pt-4 border-t border-line flex items-baseline gap-2">
                      <span className="font-editorial text-3xl text-ink tabular-nums">
                        {formatCurrency(plan.monthlyPriceUsd)}
                      </span>
                      <span className="text-xs text-muted">/ month</span>
                      <span className="ml-auto text-xs text-muted tabular-nums">
                        {formatCurrency(plan.annualPriceUsd)}/yr
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs bg-elevated border border-line rounded-xl p-3">
                      <div>
                        <span className="text-muted block">Brand Limit</span>
                        <span className="font-semibold text-ink tabular-nums">{plan.maxBrands} brands</span>
                      </div>
                      <div>
                        <span className="text-muted block">Branch Limit</span>
                        <span className="font-semibold text-ink tabular-nums">{plan.maxBranches} branches</span>
                      </div>
                    </div>

                    <ul className="mt-4 space-y-1.5 text-xs text-muted">
                      {plan.includedModules.map((mod) => (
                        <li key={mod} className="flex items-center gap-2">
                          <SolarIcon name="check-circle" active size={14} className="text-success shrink-0" />
                          <span>{mod}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Enterprise Subscriptions Table */}
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="font-editorial text-2xl text-ink">Enterprise Subscriptions</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <SolarIcon
                    name="magnifer"
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter enterprise or invoice..."
                    className="pl-9 pr-3 py-2 text-xs rounded-xl bg-surface border border-line text-ink placeholder:text-muted focus:outline-none focus:border-accent"
                  />
                </div>
                <select
                  aria-label="Filter subscriptions by enterprise type"
                  value={enterpriseTypeFilter}
                  onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
                  className="px-3 py-2 text-xs rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-accent"
                >
                  <option value="all">All Enterprise Types</option>
                  <option value="holding_group">Holding Groups</option>
                  <option value="single_enterprise">Single Enterprises</option>
                </select>
                {(['all', 'active', 'expiring', 'past_due', 'suspended'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'bg-ink text-surface border-ink'
                        : 'bg-surface text-muted border-line hover:text-ink'
                    }`}
                  >
                    {st === 'all' ? 'All' : st.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                  </button>
                ))}
              </div>
            </div>

            {filteredSubs.length === 0 ? (
              <EmptyState
                icon="card"
                title="No matching subscriptions"
                description="Adjust your status filter or search query."
              />
            ) : (
              <div className="bg-surface border border-line rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                        <th className="py-3.5 px-5">Enterprise</th>
                        <th className="py-3.5 px-4">Plan & Cycle</th>
                        <th className="py-3.5 px-4">Capacity Utilization</th>
                        <th className="py-3.5 px-4">Amount & Invoice</th>
                        <th className="py-3.5 px-4">Renewal</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-sm">
                      {filteredSubs.map((s) => {
                        const isHolding = s.enterpriseType === 'holding_group';
                        const effCap = isHolding
                          ? Math.min(s.maxBrandsConfigured, s.maxBrandsEntitlement)
                          : Math.min(s.maxBranchesConfigured, s.maxBranchesEntitlement);

                        return (
                          <tr
                            key={s.id}
                            onClick={() => setDetailSub(s)}
                            className="hover:bg-elevated/60 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-5">
                              <div className="font-medium text-ink">{s.enterpriseName}</div>
                              <div className="text-[11px] text-muted">
                                {isHolding ? 'Holding Group' : 'Single Enterprise'}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-ink font-medium">
                              {s.planName} · <span className="text-muted capitalize font-normal">{s.billingCycle}</span>
                            </td>
                            <td className="py-3.5 px-4 max-w-[180px]">
                              <CapacityBar
                                used={isHolding ? s.brandsUsed : s.branchesUsed}
                                max={effCap}
                                unit={isHolding ? 'brands' : 'branches'}
                              />
                            </td>
                            <td className="py-3.5 px-4 font-medium text-ink tabular-nums">
                              {formatCurrency(s.amountUsd)}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-muted tabular-nums">
                              {formatDateShort(s.renewalDate)}
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusIndicator status={s.status} />
                            </td>
                            <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                              <ActionMenu
                                ariaLabel={`Subscription actions for ${s.enterpriseName}`}
                                items={[
                                  {
                                    label: 'Inspect subscription details',
                                    icon: 'eye',
                                    onClick: () => setDetailSub(s),
                                  },
                                  {
                                    label: 'Open Enterprise Workspace',
                                    icon: 'buildings-2',
                                    onClick: () => navigate(`/platform/enterprises/${s.enterpriseId}`),
                                  },
                                  ...(hasPerm('subscription.manage')
                                    ? [
                                        {
                                          label: 'Modify Plan or Billing Status',
                                          icon: 'pen-new-square',
                                          onClick: () => openEditModal(s),
                                        },
                                      ]
                                    : []),
                                ]}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modify Subscription Modal */}
      <Modal
        open={Boolean(editSub)}
        onClose={() => setEditSub(null)}
        title={`Manage Subscription · ${editSub?.enterpriseName || ''}`}
        description="Entitlement ceiling changes take effect immediately on brand and branch creation guards."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditSub(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveSubscription}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save Subscription'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Plan Tier</label>
            <select
              value={editPlanId}
              onChange={(e) => setEditPlanId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.maxBrands} brands / {p.maxBranches} branches)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Billing Cycle</label>
            <select
              value={editCycle}
              onChange={(e) => setEditCycle(e.target.value as 'monthly' | 'annual')}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            >
              <option value="annual">Annual</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Subscription Status</label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as any)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            >
              <option value="active">Active</option>
              <option value="expiring">Expiring Soon</option>
              <option value="past_due">Past Due</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>
      </Modal>

      {/* Subscription Detail Modal (row click) */}
      <Modal
        open={Boolean(detailSub)}
        onClose={() => setDetailSub(null)}
        title={detailSub?.enterpriseName || 'Subscription Details'}
        description={
          detailSub
            ? `${detailSub.planName} · ${detailSub.billingCycle === 'annual' ? 'Annual' : 'Monthly'} Billing · Invoice ${detailSub.lastInvoiceNumber}`
            : undefined
        }
        size="md"
        footer={
          detailSub && (
            <>
              <button
                type="button"
                onClick={() => {
                  const entId = detailSub.enterpriseId;
                  setDetailSub(null);
                  navigate(`/platform/enterprises/${entId}`);
                }}
                className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
              >
                Open Enterprise Workspace
              </button>
              {hasPerm('subscription.manage') && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailSub;
                    setDetailSub(null);
                    openEditModal(target);
                  }}
                  className="px-4 py-2 text-xs font-medium rounded-xl bg-accent text-white hover:opacity-95 cursor-pointer"
                >
                  Modify Subscription
                </button>
              )}
            </>
          )
        }
      >
        {detailSub && (() => {
          const matchedPlan = plans.find((p) => p.id === detailSub.planId);
          const isHolding = detailSub.enterpriseType === 'holding_group';
          const effBrandCap = Math.min(detailSub.maxBrandsConfigured, detailSub.maxBrandsEntitlement);
          const effBranchCap = Math.min(detailSub.maxBranchesConfigured, detailSub.maxBranchesEntitlement);
          return (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
                <div>
                  <span className="text-muted block">Enterprise Model</span>
                  <span className="font-semibold text-ink mt-0.5 block">
                    {isHolding ? 'Holding Group' : 'Single Enterprise'}
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Billing Status</span>
                  <div className="mt-1"><StatusIndicator status={detailSub.status} /></div>
                </div>
                <div>
                  <span className="text-muted block">Amount</span>
                  <span className="font-semibold text-ink tabular-nums mt-0.5 block">
                    {formatCurrency(detailSub.amountUsd)} / {detailSub.billingCycle}
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Next Renewal</span>
                  <span className="font-medium text-ink tabular-nums mt-0.5 block">
                    {formatDateShort(detailSub.renewalDate)}
                  </span>
                </div>
              </div>

              <div className="space-y-3 p-4 rounded-xl bg-surface border border-line">
                <div className="font-semibold text-ink">Entitlement Capacity Usage</div>
                <CapacityBar used={detailSub.brandsUsed} max={Math.max(1, effBrandCap)} unit="brands" />
                <CapacityBar used={detailSub.branchesUsed} max={Math.max(1, effBranchCap)} unit="branches" />
              </div>

              {matchedPlan && (
                <div className="p-4 rounded-xl bg-elevated border border-line">
                  <div className="font-semibold text-ink mb-2">Included Modules ({matchedPlan.name})</div>
                  <ul className="space-y-1.5 text-muted">
                    {matchedPlan.includedModules.map((mod) => (
                      <li key={mod} className="flex items-center gap-2">
                        <SolarIcon name="check-circle" active size={14} className="text-success shrink-0" />
                        <span>{mod}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
