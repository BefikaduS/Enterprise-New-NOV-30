import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { apiRequest } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { AssignManagerModal, type AssignTarget } from '../../components/feedback/AssignManagerModal';
import {
  ActionMenu,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  RoleIconLabel,
  SkeletonRows,
  StatusIndicator,
  formatDateShort,
  formatDateTime,
  getRoleIcon,
} from '../../components/ui/Primitives';
import type { Branch, Brand, Enterprise, Listing, RoleType, ScopeType, UserProfile } from '../../types/domain';

interface ScopeOption {
  id: string;
  label: string;
  sublabel: string;
  scopeType: ScopeType;
}

const ROLE_LABELS: Record<RoleType, string> = {
  super_admin: 'Super Admin',
  enterprise_head_office_admin: 'Head Office Admin',
  brand_admin: 'Brand Admin',
  listing_manager: 'Venue Manager',
  branch_manager: 'Branch Manager',
};

const ROLE_DESCRIPTIONS: Record<RoleType, string> = {
  super_admin:
    'Full platform authority identical to your Super Admin role — create enterprises, manage subscriptions, industries, contracts, audit logs, and invite other Super Admins.',
  enterprise_head_office_admin:
    'Manages enterprise brands, branches, scoped administrators, contracts, and reporting for a single enterprise.',
  brand_admin:
    'Manages a single primary brand, its owned brands, business linking requests, and venue managers.',
  listing_manager:
    'Operates day-to-day profile, menu, reservations, and hours for an assigned venue.',
  branch_manager:
    'Oversees local branch operations, guest services, and branch reporting under a primary brand.',
};

const ROLE_TO_SCOPE: Record<RoleType, ScopeType> = {
  super_admin: 'platform',
  enterprise_head_office_admin: 'enterprise',
  brand_admin: 'brand',
  listing_manager: 'listing',
  branch_manager: 'branch',
};

function generateClientTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MRD-${seg(4)}-${seg(4)}`;
}

// ============================================================
// DEDICATED FULL-PAGE: INVITE ADMINISTRATOR (WITH TEMP PASSWORD & EDITABLE FINAL REVIEW)
// ============================================================

export const InviteAdministratorPage: React.FC<{
  scopedEnterpriseId?: string;
  scopedBrandId?: string;
}> = ({ scopedEnterpriseId, scopedBrandId }) => {
  const { user, navigate, pushToast, bumpDataVersion } = useApp();

  const isSuperAdmin = Boolean(user?.assignments.some((a) => a.role === 'super_admin'));
  const isEnterpriseAdmin = Boolean(user?.assignments.some((a) => a.role === 'enterprise_head_office_admin'));
  const isBrandAdmin = Boolean(user?.assignments.some((a) => a.role === 'brand_admin'));

  const allowedInviteRoles = useMemo<RoleType[]>(() => {
    if (isSuperAdmin) {
      if (!scopedEnterpriseId && !scopedBrandId) {
        return ['super_admin', 'enterprise_head_office_admin', 'brand_admin', 'listing_manager', 'branch_manager'];
      }
      return ['enterprise_head_office_admin', 'brand_admin', 'listing_manager', 'branch_manager'];
    }
    if (isEnterpriseAdmin) {
      const scopedAssignment = user?.assignments.find((a) => a.enterpriseId === scopedEnterpriseId);
      if (scopedAssignment?.enterpriseType === 'single_enterprise' || scopedEnterpriseId === 'ent-haile') {
        return ['branch_manager', 'enterprise_head_office_admin'];
      }
      return ['brand_admin', 'listing_manager', 'enterprise_head_office_admin'];
    }
    if (isBrandAdmin) {
      return ['listing_manager'];
    }
    return [];
  }, [isSuperAdmin, isEnterpriseAdmin, isBrandAdmin, scopedEnterpriseId, scopedBrandId, user]);

  const backRoute = scopedBrandId
    ? `/brand/${scopedBrandId}/administrators`
    : scopedEnterpriseId
    ? `/enterprise/${scopedEnterpriseId}/administrators`
    : '/platform/administrators';

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [returnToReview, setReturnToReview] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251 91 100 0000');
  const [jobTitle, setJobTitle] = useState('');
  const [role, setRole] = useState<RoleType>(allowedInviteRoles[0] || 'brand_admin');
  const [scopeId, setScopeId] = useState('');
  const [expiryHours, setExpiryHours] = useState(48);
  const [tempPassword, setTempPassword] = useState(() => generateClientTempPassword());
  const [showTempPw, setShowTempPw] = useState(true);

  const [scopeOptions, setScopeOptions] = useState<ScopeOption[]>([]);
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');
  const [loadingScopes, setLoadingScopes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createdResult, setCreatedResult] = useState<{
    fullName: string;
    email: string;
    role: RoleType;
    scopeName: string;
    temporaryCredential: string | null;
    expiresAt: string;
    message: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  useEffect(() => {
    if (allowedInviteRoles.length > 0 && !allowedInviteRoles.includes(role)) {
      setRole(allowedInviteRoles[0]);
    }
  }, [allowedInviteRoles, role]);

  useEffect(() => {
    let active = true;
    setLoadingScopes(true);
    setScopeId('');
    const targetScopeType = ROLE_TO_SCOPE[role];

    if (targetScopeType === 'platform') {
      setScopeOptions([
        {
          id: 'platform',
          label: 'Meridian Platform',
          sublabel: 'Full Platform Authority · All Enterprises, Roles & Settings',
          scopeType: 'platform',
        },
      ]);
      setScopeId('platform');
      setLoadingScopes(false);
      return;
    }

    (async () => {
      try {
        const opts: ScopeOption[] = [];
        if (isSuperAdmin && !scopedEnterpriseId && !scopedBrandId) {
          const entRes = await apiRequest<{ items: Enterprise[] }>('/enterprises');
          const filteredEnts =
            enterpriseTypeFilter === 'all'
              ? entRes.items
              : entRes.items.filter((e) => e.type === enterpriseTypeFilter);
          if (targetScopeType === 'enterprise') {
            for (const e of filteredEnts) {
              opts.push({
                id: e.id,
                label: e.headOfficeName,
                sublabel: `${e.displayName} · ${e.type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}`,
                scopeType: 'enterprise',
              });
            }
          } else {
            const sampleEnts = filteredEnts.slice(0, 12);
            const details = await Promise.all(
              sampleEnts.map((e) =>
                apiRequest<{
                  enterprise: Enterprise;
                  brands: Brand[];
                  listings: Listing[];
                  branches: Branch[];
                }>(`/enterprises/${e.id}`).catch(() => null)
              )
            );
            for (const det of details) {
              if (!det) continue;
              if (targetScopeType === 'brand') {
                for (const b of det.brands) {
                  opts.push({
                    id: b.id,
                    label: b.name,
                    sublabel: `${det.enterprise.displayName} · ${b.category}`,
                    scopeType: 'brand',
                  });
                }
              } else if (targetScopeType === 'listing') {
                for (const l of det.listings) {
                  opts.push({
                    id: l.id,
                    label: l.name,
                    sublabel: `${l.brandName || det.enterprise.displayName} · Owned Brand`,
                    scopeType: 'listing',
                  });
                }
              } else if (targetScopeType === 'branch') {
                for (const br of det.branches) {
                  opts.push({
                    id: br.id,
                    label: br.name,
                    sublabel: `${br.brandName} · ${br.city}`,
                    scopeType: 'branch',
                  });
                }
              }
            }
          }
        } else if (scopedEnterpriseId || user?.primaryAssignment?.enterpriseId) {
          const entId = scopedEnterpriseId || user!.primaryAssignment!.enterpriseId!;
          const det = await apiRequest<{
            enterprise: Enterprise;
            brands: Brand[];
            listings: Listing[];
            branches: Branch[];
          }>(`/enterprises/${entId}`);

          if (targetScopeType === 'enterprise') {
            opts.push({
              id: det.enterprise.id,
              label: det.enterprise.headOfficeName,
              sublabel: det.enterprise.displayName,
              scopeType: 'enterprise',
            });
          } else if (targetScopeType === 'brand') {
            for (const b of det.brands) {
              opts.push({
                id: b.id,
                label: b.name,
                sublabel: `${det.enterprise.displayName} · ${b.category}`,
                scopeType: 'brand',
              });
            }
          } else if (targetScopeType === 'listing') {
            for (const l of det.listings) {
              opts.push({
                id: l.id,
                label: l.name,
                sublabel: `${l.brandName || det.enterprise.displayName} · Owned Brand`,
                scopeType: 'listing',
              });
            }
          } else if (targetScopeType === 'branch') {
            for (const br of det.branches) {
              opts.push({
                id: br.id,
                label: br.name,
                sublabel: `${br.city}${br.isHeadquarters ? ' · Headquarters' : ''}`,
                scopeType: 'branch',
              });
            }
          }
        } else if (scopedBrandId || user?.primaryAssignment?.brandId) {
          const bId = scopedBrandId || user!.primaryAssignment!.brandId!;
          const det = await apiRequest<{ brand: Brand; ownedListings: Listing[] }>(`/brands/${bId}`);
          for (const l of det.ownedListings) {
            opts.push({
              id: l.id,
              label: l.name,
              sublabel: `${det.brand.name} · Owned Brand`,
              scopeType: 'listing',
            });
          }
        }

        if (active) {
          setScopeOptions(opts);
          if (opts.length > 0) setScopeId(opts[0].id);
        }
      } catch {
        if (active) setScopeOptions([]);
      } finally {
        if (active) setLoadingScopes(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [role, isSuperAdmin, scopedEnterpriseId, scopedBrandId, user, enterpriseTypeFilter]);

  const selectedScopeObj = scopeOptions.find((o) => o.id === scopeId);

  const validateCurrentStep = (s: number): boolean => {
    setError(null);
    if (s === 1) {
      if (!fullName.trim() || !email.trim() || !email.includes('@')) {
        setError('Please enter the administrator’s full name and a valid work email address.');
        return false;
      }
    }
    if (s === 3) {
      if (!scopeId) {
        setError('Please pick a workspace or entity for this administrator.');
        return false;
      }
      if (tempPassword.trim().length < 8) {
        setError('The temporary password must be at least 8 characters long.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep(step)) return;
    if (returnToReview) {
      setReturnToReview(false);
      setStep(4);
    } else {
      setStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4);
    }
  };

  const editFromReview = (targetStep: 1 | 2 | 3) => {
    setError(null);
    setReturnToReview(true);
    setStep(targetStep);
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        administrator: UserProfile;
        temporaryCredential: string | null;
        expiresAt: string;
        message: string;
      }>('/administrators/invite', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          jobTitle: jobTitle.trim(),
          role,
          scopeType: ROLE_TO_SCOPE[role],
          scopeId: role === 'super_admin' ? null : scopeId,
          expiryHours,
          temporaryPassword: tempPassword.trim(),
        },
      });
      bumpDataVersion();
      setCreatedResult({
        fullName: res.administrator.fullName,
        email: res.administrator.email,
        role,
        scopeName: selectedScopeObj?.label || scopeId,
        temporaryCredential: res.temporaryCredential,
        expiresAt: res.expiresAt,
        message: res.message,
      });
      pushToast('success', 'Administrator invited', `${res.administrator.fullName} is ready for first-login activation.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to send this administrator invitation right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels = ['Identity', 'Role', 'Scope & Temp Password', 'Final Review'];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-xs text-muted">
        <button
          type="button"
          onClick={() => navigate(backRoute)}
          className="inline-flex items-center gap-1.5 hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to Administrators
        </button>
      </div>

      <PageHeader
        kicker="Identity Governance · New Administrator"
        title={createdResult ? 'Administrator Invitation Ready' : 'Invite Scoped Administrator'}
        subtitle={
          createdResult
            ? 'Share the temporary password securely. They will be prompted to create a permanent password on first sign-in.'
            : 'Assign a role, limit workspace access strictly to their scope, and issue a one-time temporary password.'
        }
      />

      {createdResult ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-surface border border-line rounded-2xl p-6 space-y-6"
        >
          <div className="p-4 rounded-xl bg-success/10 border border-success/30 text-success text-xs flex items-start gap-2.5">
            <SolarIcon name="check-circle" active size={18} className="shrink-0 mt-0.5" />
            <div>
              <strong>{createdResult.fullName}</strong> ({createdResult.email}) has been assigned to{' '}
              <strong>{createdResult.scopeName}</strong>.
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-elevated border border-line text-xs">
            <div>
              <span className="text-muted block">Assigned Role</span>
              <div className="mt-1">
                <RoleIconLabel role={createdResult.role} size={14} />
              </div>
            </div>
            <div>
              <span className="text-muted block">Authorized Scope</span>
              <span className="font-semibold text-ink mt-1 block">{createdResult.scopeName}</span>
            </div>
            <div>
              <span className="text-muted block">Credential Expires</span>
              <span className="font-medium text-ink mt-1 block tabular-nums">
                {formatDateTime(createdResult.expiresAt)}
              </span>
            </div>
          </div>

          {createdResult.temporaryCredential && (
            <div className="p-5 rounded-xl border border-accent/40 bg-accent/[0.05] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">One-Time Temporary Password (Shown Once)</span>
                <span className="text-[11px] text-muted">Stored securely as a one-way hash</span>
              </div>
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface border border-line">
                <code className="font-mono text-base font-semibold text-ink tracking-wide select-all">
                  {createdResult.temporaryCredential}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(createdResult.temporaryCredential || '');
                    setCopiedCred(true);
                    pushToast('info', 'Temporary password copied');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer"
                >
                  <SolarIcon name={copiedCred ? 'check-circle' : 'copy'} size={14} />
                  {copiedCred ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-xs text-muted leading-relaxed">{createdResult.message}</p>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(backRoute)}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Return to Administrators
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="space-y-5">
          {/* Step Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {stepLabels.map((lbl, idx) => {
              const sNum = (idx + 1) as 1 | 2 | 3 | 4;
              const active = step === sNum;
              const done = step > sNum;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    if (sNum < step) {
                      setReturnToReview(false);
                      setStep(sNum);
                    }
                  }}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    active
                      ? 'border-accent bg-accent/[0.06] text-ink'
                      : done
                      ? 'border-line bg-surface text-ink hover:border-accent/40 cursor-pointer'
                      : 'border-line bg-surface text-muted cursor-default'
                  }`}
                >
                  <div className={`h-1 rounded-full mb-2 ${active || done ? 'bg-accent' : 'bg-line'}`} />
                  <div className="text-[11px] font-semibold truncate">
                    {sNum}. {lbl}
                  </div>
                </button>
              );
            })}
          </div>

          {returnToReview && step < 4 && (
            <div className="p-3.5 rounded-xl bg-accent/[0.06] border border-accent/30 flex items-center justify-between gap-3 text-xs">
              <span className="text-ink font-medium">Editing section from Final Review</span>
              <button
                type="button"
                onClick={handleNext}
                className="font-semibold text-accent hover:underline cursor-pointer"
              >
                Save & return to Final Review →
              </button>
            </div>
          )}

          {error && <ErrorBanner message={error} />}

          <motion.div
            key={step}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            className="bg-surface border border-line rounded-2xl p-6 space-y-5"
          >
            {step === 1 && (
              <div className="space-y-4">
                <h2 className="font-editorial text-2xl text-ink">Administrator Identity</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Full Name *</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Selamawit Tadesse"
                      className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Corporate Email *</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@demo.enterprise.local"
                      className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Phone Number</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">Job Title</label>
                    <input
                      type="text"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="Operations Director"
                      className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Select Administrative Role</h2>
                  <p className="text-xs text-muted mt-1">
                    Each role has a clear boundary of authority enforced by the server.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {allowedInviteRoles.map((r) => {
                    const selected = role === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                          selected
                            ? 'border-accent bg-accent/[0.06]'
                            : 'border-line bg-elevated hover:border-muted/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                selected
                                  ? 'bg-accent text-white border-accent'
                                  : 'bg-surface text-accent border-line'
                              }`}
                            >
                              <SolarIcon name={getRoleIcon(r)} active size={18} />
                            </div>
                            <div>
                              <span className="text-sm font-semibold text-ink block">{ROLE_LABELS[r]}</span>
                              <span className="text-[11px] text-muted capitalize">{ROLE_TO_SCOPE[r]} scope</span>
                            </div>
                          </div>
                          {selected && <SolarIcon name="check-circle" active size={18} className="text-accent shrink-0" />}
                        </div>
                        <p className="mt-2.5 text-xs text-muted leading-relaxed">{ROLE_DESCRIPTIONS[r]}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <h2 className="font-editorial text-2xl text-ink">Target Scope & Temporary Password</h2>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">
                    {role === 'super_admin'
                      ? 'Authorized Authority Scope'
                      : `Target ${ROLE_TO_SCOPE[role].charAt(0).toUpperCase() + ROLE_TO_SCOPE[role].slice(1)} Entity *`}
                  </label>
                  {role === 'super_admin' ? (
                    <div className="p-4 rounded-xl bg-accent/[0.06] border border-accent/30 flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-accent text-white flex items-center justify-center shrink-0 mt-0.5">
                        <SolarIcon name={getRoleIcon('super_admin')} active size={18} />
                      </div>
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-ink">Meridian Platform · Full Super Admin Access</div>
                        <p className="text-xs text-muted leading-relaxed">
                          This administrator will receive the exact same platform-wide capabilities as your Super Admin account, including creating enterprises, managing contracts, configuring industries, viewing audit logs, and inviting other administrators.
                        </p>
                      </div>
                    </div>
                  ) : loadingScopes ? (
                    <SkeletonRows rows={3} />
                  ) : scopeOptions.length === 0 ? (
                    <p className="text-xs text-danger p-3 rounded-xl border border-danger/30 bg-danger/5">
                      No compatible entities are available under your authority for this role.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {isSuperAdmin && !scopedEnterpriseId && !scopedBrandId && (
                        <select
                          aria-label="Filter target entities by enterprise type"
                          value={enterpriseTypeFilter}
                          onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
                          className="w-full h-10 px-3 text-xs rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-accent"
                        >
                          <option value="all">All Enterprise Types</option>
                          <option value="holding_group">Holding Groups Only</option>
                          <option value="single_enterprise">Single Enterprises Only</option>
                        </select>
                      )}
                      <select
                        value={scopeId}
                        onChange={(e) => setScopeId(e.target.value)}
                        className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                      >
                        {scopeOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label} — {opt.sublabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Temporary Password Panel */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-ink">
                        Temporary Onboarding Password *
                      </label>
                      <p className="text-[11px] text-muted mt-0.5">
                        Required for first-time login. Automatically invalidated once they set a permanent password.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTempPassword(generateClientTempPassword())}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer"
                    >
                      <SolarIcon name="restart" size={14} />
                      Generate new
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showTempPw ? 'text' : 'password'}
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-surface border border-line text-sm font-mono text-ink focus:outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      aria-label={showTempPw ? 'Hide password' : 'Show password'}
                      onClick={() => setShowTempPw((v) => !v)}
                      className="absolute right-2 top-1.5 w-8 h-8 flex items-center justify-center text-muted hover:text-ink cursor-pointer"
                    >
                      <SolarIcon name={showTempPw ? 'eye-closed' : 'eye'} size={17} />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink mb-1.5">
                    Temporary Password Expiry Window
                  </label>
                  <select
                    value={expiryHours}
                    onChange={(e) => setExpiryHours(Number(e.target.value))}
                    className="w-full h-11 px-3.5 text-sm rounded-xl bg-elevated border border-line text-ink focus:outline-none focus:border-accent"
                  >
                    <option value={24}>24 hours</option>
                    <option value={48}>48 hours (Recommended)</option>
                    <option value={72}>72 hours</option>
                    <option value={168}>7 days</option>
                  </select>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Final Review</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Verify every detail below. Click Edit on any section to jump straight back and update it.
                  </p>
                </div>

                {/* Editable Section 1: Identity */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">1. Administrator Identity</span>
                    <button
                      type="button"
                      onClick={() => editFromReview(1)}
                      className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                    >
                      <SolarIcon name="pen-new-square" size={14} />
                      Edit
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-muted block">Full Name</span>
                      <span className="font-medium text-ink">{fullName}</span>
                    </div>
                    <div>
                      <span className="text-muted block">Email</span>
                      <span className="font-mono text-ink">{email}</span>
                    </div>
                    <div>
                      <span className="text-muted block">Phone</span>
                      <span className="text-ink">{phone || '—'}</span>
                    </div>
                    <div>
                      <span className="text-muted block">Job Title</span>
                      <span className="text-ink">{jobTitle || '—'}</span>
                    </div>
                  </div>
                </div>

                {/* Editable Section 2: Role */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">2. Role Assignment</span>
                    <button
                      type="button"
                      onClick={() => editFromReview(2)}
                      className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                    >
                      <SolarIcon name="pen-new-square" size={14} />
                      Edit
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <RoleIconLabel role={role} size={16} />
                    <span className="text-muted capitalize">{ROLE_TO_SCOPE[role]} boundary</span>
                  </div>
                </div>

                {/* Editable Section 3: Scope & Temporary Password */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">3. Scope & Temporary Password</span>
                    <button
                      type="button"
                      onClick={() => editFromReview(3)}
                      className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                    >
                      <SolarIcon name="pen-new-square" size={14} />
                      Edit
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <span className="text-muted block">Authorized Scope</span>
                      <span className="font-semibold text-ink">{selectedScopeObj?.label || scopeId}</span>
                    </div>
                    <div>
                      <span className="text-muted block">Temporary Password</span>
                      <span className="font-mono font-semibold text-ink">{tempPassword}</span>
                    </div>
                    <div>
                      <span className="text-muted block">Validity Window</span>
                      <span className="text-ink tabular-nums">{expiryHours} hours</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Controls */}
            <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (step > 1) {
                    setReturnToReview(false);
                    setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
                  } else {
                    navigate(backRoute);
                  }
                }}
                className="px-4 py-2.5 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
              >
                {step > 1 ? 'Previous' : 'Cancel'}
              </button>
              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-5 py-2.5 text-xs font-medium rounded-xl bg-accent text-white hover:bg-accent-hover cursor-pointer"
                >
                  {returnToReview ? 'Save & Return to Review' : 'Continue'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmit}
                  className="px-6 py-2.5 text-xs font-medium rounded-xl bg-accent text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Sending Invitation...' : 'Create Administrator & Issue Temporary Password'}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// ADMINISTRATORS DIRECTORY PAGE
// ============================================================

export const AdministratorsFeature: React.FC<{
  title?: string;
  subtitle?: string;
  kicker?: string;
  scopedEnterpriseId?: string;
  scopedBrandId?: string;
}> = ({
  title = 'Administrators & Access',
  subtitle = 'Provision scoped administrators, manage role assignments, and issue one-time temporary onboarding credentials.',
  kicker = 'Identity Governance',
  scopedEnterpriseId,
  scopedBrandId,
}) => {
  const { user, navigate, hasPerm, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [items, setItems] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending_activation' | 'suspended'>('all');
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise' | 'platform'>('all');
  const [unassigned, setUnassigned] = useState<{
    enterprises: Array<{ id: string; code: string; name: string; headOfficeName: string; enterpriseType: string }>;
    brands: Array<{ id: string; name: string; category: string; enterpriseName: string; enterpriseType: string }>;
    listings: Array<{ id: string; name: string; category: string; brandName: string | null; enterpriseName: string | null }>;
    branches: Array<{ id: string; name: string; city: string; enterpriseName: string }>;
    unassignedUsers: UserProfile[];
    dismissedCount?: number;
  } | null>(null);
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null);
  const [unassignedModalOpen, setUnassignedModalOpen] = useState(false);
  const [unassignedTab, setUnassignedTab] = useState<'all' | 'enterprise' | 'brand' | 'branch' | 'listing'>('all');
  const [unassignedSearch, setUnassignedSearch] = useState('');
  const [clearingUnassigned, setClearingUnassigned] = useState(false);

  const [detailUser, setDetailUser] = useState<UserProfile | null>(null);
  const [tempCredReveal, setTempCredReveal] = useState<{
    fullName: string;
    email: string;
    temporaryCredential: string;
    expiresAt: string;
    note: string;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  const [suspendTarget, setSuspendTarget] = useState<UserProfile | null>(null);
  const [suspendBusy, setSuspendBusy] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<{
    user: UserProfile;
    assignmentId: string;
    role: RoleType;
    scopeName: string;
  } | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  // Grant another Brand / Branch / Business role to an existing manager
  const [grantUser, setGrantUser] = useState<UserProfile | null>(null);
  const [assignableScopes, setAssignableScopes] = useState<{
    enterprises: Array<{ id: string; name: string; head_office_name: string; type: string }>;
    brands: Array<{ id: string; name: string; category: string; enterprise_id: string; enterprise_name: string }>;
    branches: Array<{ id: string; name: string; city: string; enterprise_id: string; enterprise_name: string }>;
    listings: Array<{ id: string; name: string; category: string; enterprise_id: string; brand_name: string | null; enterprise_name: string | null }>;
  } | null>(null);
  const [grantRole, setGrantRole] = useState<'brand_admin' | 'branch_manager' | 'listing_manager' | 'enterprise_head_office_admin'>('brand_admin');
  const [grantScopeId, setGrantScopeId] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);

  const isSuperAdmin = Boolean(user?.assignments.some((a) => a.role === 'super_admin'));
  const isEnterpriseAdmin = Boolean(user?.assignments.some((a) => a.role === 'enterprise_head_office_admin'));
  const isBrandAdmin = Boolean(user?.assignments.some((a) => a.role === 'brand_admin'));

  const canInvite = hasPerm('user.invite') && (isSuperAdmin || isEnterpriseAdmin || isBrandAdmin);
  const inviteRoute = scopedBrandId
    ? `/brand/${scopedBrandId}/administrators/new`
    : scopedEnterpriseId
    ? `/enterprise/${scopedEnterpriseId}/administrators/new`
    : '/platform/administrators/new';

  const fetchAdministrators = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, unRes, scopesRes] = await Promise.all([
        apiRequest<{ items: UserProfile[] }>('/administrators'),
        apiRequest<any>('/administrators/unassigned-scopes').catch(() => null),
        apiRequest<any>('/role-assignments/assignable-scopes').catch(() => null),
      ]);
      setItems(res.items);
      if (unRes) setUnassigned(unRes);
      if (scopesRes) setAssignableScopes(scopesRes);
    } catch (err: any) {
      setError(err?.message || 'Unable to load administrators.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdministrators();
  }, [fetchAdministrators, dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((u) => {
      if (statusFilter !== 'all' && u.accountStatus !== statusFilter) return false;
      if (enterpriseTypeFilter !== 'all') {
        if (enterpriseTypeFilter === 'platform') {
          if (!u.assignments.some((a) => a.scopeType === 'platform')) return false;
        } else {
          if (!u.assignments.some((a) => a.enterpriseType === enterpriseTypeFilter)) return false;
        }
      }
      if (!q) return true;
      const scopeText = u.assignments.map((a) => `${a.scopeName} ${a.role}`).join(' ').toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.jobTitle.toLowerCase().includes(q) ||
        scopeText.includes(q)
      );
    });
  }, [items, search, statusFilter, enterpriseTypeFilter]);

  const handleRegenerateCredential = async (target: UserProfile) => {
    try {
      const res = await apiRequest<{ temporaryCredential: string; expiresAt: string }>(
        `/administrators/${target.id}/regenerate-credential`,
        { method: 'POST' }
      );
      setCopiedCred(false);
      setTempCredReveal({
        fullName: target.fullName,
        email: target.email,
        temporaryCredential: res.temporaryCredential,
        expiresAt: res.expiresAt,
        note: 'Previous temporary password has been revoked. Share this one-time password securely.',
      });
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Unable to regenerate credential', err?.message);
    }
  };

  const handleConfirmSuspendToggle = async () => {
    if (!suspendTarget) return;
    setSuspendBusy(true);
    try {
      const nextAction = suspendTarget.accountStatus === 'suspended' ? 'restored' : 'suspended';
      await apiRequest(`/administrators/${suspendTarget.id}/suspend`, { method: 'POST' });
      pushToast(
        'success',
        `Account ${nextAction}`,
        `${suspendTarget.fullName}'s account is now ${nextAction === 'suspended' ? 'suspended and signed out' : 'active'}.`
      );
      setSuspendTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Action failed', err?.message);
    } finally {
      setSuspendBusy(false);
    }
  };

  const handleConfirmRevokeAssignment = async () => {
    if (!revokeTarget) return;
    setRevokeBusy(true);
    try {
      await apiRequest(`/role-assignments/${revokeTarget.assignmentId}/revoke`, { method: 'POST' });
      pushToast(
        'success',
        'Scoped assignment revoked',
        `Removed ${ROLE_LABELS[revokeTarget.role]} access for ${revokeTarget.scopeName}. Account remains intact.`
      );
      setRevokeTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Unable to revoke assignment', err?.message);
    } finally {
      setRevokeBusy(false);
    }
  };

  const copyCredential = async (cred: string) => {
    try {
      await navigator.clipboard.writeText(cred);
      setCopiedCred(true);
    } catch {
      pushToast('info', 'Copy manually', 'Select and copy the temporary password text.');
    }
  };

  const activeCount = items.filter((u) => u.accountStatus === 'active').length;
  const pendingCount = items.filter((u) => u.accountStatus === 'pending_activation').length;
  const suspendedCount = items.filter((u) => u.accountStatus === 'suspended').length;

  return (
    <div>
      <PageHeader
        kicker={kicker}
        title={title}
        subtitle={subtitle}
        action={
          canInvite ? (
            <button
              type="button"
              onClick={() => navigate(inviteRoute)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
            >
              <SolarIcon name="user-plus-rounded" active size={18} />
              <span>Invite Administrator</span>
            </button>
          ) : undefined
        }
      />

      {/* Compact Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Total Administrators</p>
          <p className="mt-1 font-editorial text-3xl text-ink tabular-nums">{items.length}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Active Accounts</p>
          <p className="mt-1 font-editorial text-3xl text-success tabular-nums">{activeCount}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Pending Activation</p>
          <p className="mt-1 font-editorial text-3xl text-warning tabular-nums">{pendingCount}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Suspended</p>
          <p className="mt-1 font-editorial text-3xl text-danger tabular-nums">{suspendedCount}</p>
        </div>
      </div>

      {/* Unassigned Roles & Scopes Queue (Top 5 organized preview + See all + Clear) */}
      {(() => {
        if (!unassigned || !hasPerm('user.assign_role')) return null;

        type FlatUnassigned = {
          key: string;
          scopeType: 'enterprise' | 'brand' | 'listing' | 'branch';
          scopeId: string;
          role: 'enterprise_head_office_admin' | 'brand_admin' | 'listing_manager' | 'branch_manager';
          title: string;
          roleBadge: string;
          meta: string;
          target: AssignTarget;
        };

        const combined: FlatUnassigned[] = [
          ...unassigned.enterprises.map((e) => ({
            key: `enterprise:${e.id}`,
            scopeType: 'enterprise' as const,
            scopeId: e.id,
            role: 'enterprise_head_office_admin' as const,
            title: e.headOfficeName,
            roleBadge: 'Head Office',
            meta: `${e.name} · ${e.enterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}`,
            target: {
              role: 'enterprise_head_office_admin' as const,
              scopeType: 'enterprise' as const,
              scopeId: e.id,
              scopeName: e.headOfficeName,
              subtitle: `Assign Head Office Admin with temporary password for ${e.name}.`,
            },
          })),
          ...unassigned.brands.map((b) => ({
            key: `brand:${b.id}`,
            scopeType: 'brand' as const,
            scopeId: b.id,
            role: 'brand_admin' as const,
            title: b.name,
            roleBadge: 'Brand Admin',
            meta: b.enterpriseName,
            target: {
              role: 'brand_admin' as const,
              scopeType: 'brand' as const,
              scopeId: b.id,
              scopeName: b.name,
              subtitle: `Assign Brand Admin with temporary password for ${b.name}.`,
            },
          })),
          ...unassigned.branches.map((br) => ({
            key: `branch:${br.id}`,
            scopeType: 'branch' as const,
            scopeId: br.id,
            role: 'branch_manager' as const,
            title: br.name,
            roleBadge: 'Branch Manager',
            meta: `${br.city} · ${br.enterpriseName}`,
            target: {
              role: 'branch_manager' as const,
              scopeType: 'branch' as const,
              scopeId: br.id,
              scopeName: br.name,
              subtitle: `Assign Branch Manager with temporary password for ${br.name}.`,
            },
          })),
          ...unassigned.listings.map((l) => ({
            key: `listing:${l.id}`,
            scopeType: 'listing' as const,
            scopeId: l.id,
            role: 'listing_manager' as const,
            title: l.name,
            roleBadge: 'Business Manager',
            meta: l.brandName || l.enterpriseName || l.category,
            target: {
              role: 'listing_manager' as const,
              scopeType: 'listing' as const,
              scopeId: l.id,
              scopeName: l.name,
              subtitle: `Assign Business Manager with temporary password for ${l.name}.`,
            },
          })),
        ];

        const dismissedCount = unassigned.dismissedCount || 0;
        if (combined.length === 0 && dismissedCount === 0) return null;

        const handleClearItems = async (payload: {
          items?: Array<{ scopeType: 'enterprise' | 'brand' | 'listing' | 'branch'; scopeId: string }>;
          clearAll?: boolean;
          scopeTypes?: Array<'enterprise' | 'brand' | 'listing' | 'branch'>;
        }) => {
          setClearingUnassigned(true);
          try {
            const res = await apiRequest<{ clearedCount: number }>('/administrators/unassigned-scopes/clear', {
              method: 'POST',
              body: payload,
            });
            pushToast('success', 'Unassigned queue cleared', `Cleared ${res.clearedCount} unassigned role item(s).`);
            bumpDataVersion();
          } catch (err: any) {
            pushToast('error', 'Unable to clear unassigned items', err?.message);
          } finally {
            setClearingUnassigned(false);
          }
        };

        const handleRestoreCleared = async () => {
          setClearingUnassigned(true);
          try {
            await apiRequest('/administrators/unassigned-scopes/restore', { method: 'POST' });
            pushToast('info', 'Restored cleared unassigned roles');
            bumpDataVersion();
          } finally {
            setClearingUnassigned(false);
          }
        };

        if (combined.length === 0 && dismissedCount > 0) {
          return (
            <div className="mb-6 px-4 py-3 rounded-2xl bg-surface border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted">
                All unassigned role alerts cleared ({dismissedCount} hidden).
              </span>
              <button
                type="button"
                disabled={clearingUnassigned}
                onClick={handleRestoreCleared}
                className="font-medium text-accent hover:underline cursor-pointer"
              >
                Restore cleared unassigned roles
              </button>
            </div>
          );
        }

        const previewItems = combined.slice(0, 5);
        const modalItems = combined.filter((item) => {
          if (unassignedTab !== 'all' && item.scopeType !== unassignedTab) return false;
          const q = unassignedSearch.trim().toLowerCase();
          if (!q) return true;
          return (
            item.title.toLowerCase().includes(q) ||
            item.meta.toLowerCase().includes(q) ||
            item.roleBadge.toLowerCase().includes(q)
          );
        });

        return (
          <>
            <div className="mb-6 bg-surface border border-warning/35 rounded-2xl p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-warning/10 text-warning flex items-center justify-center shrink-0">
                    <SolarIcon name="user-plus-rounded" active size={17} />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-ink">Unassigned Roles & Workspaces</h2>
                      <span className="px-2 py-0.5 rounded-full bg-warning/15 text-warning text-[11px] font-semibold tabular-nums">
                        {combined.length} unassigned
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      {[
                        unassigned.enterprises.length ? `${unassigned.enterprises.length} Head Office` : '',
                        unassigned.brands.length ? `${unassigned.brands.length} Brands` : '',
                        unassigned.branches.length ? `${unassigned.branches.length} Branches` : '',
                        unassigned.listings.length ? `${unassigned.listings.length} Businesses` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {dismissedCount > 0 && (
                    <button
                      type="button"
                      disabled={clearingUnassigned}
                      onClick={handleRestoreCleared}
                      className="px-2.5 py-1.5 rounded-lg border border-line bg-elevated text-[11px] font-medium text-muted hover:text-ink cursor-pointer"
                    >
                      Restore ({dismissedCount})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={clearingUnassigned}
                    onClick={() => handleClearItems({ clearAll: true })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-muted hover:text-danger hover:border-danger/40 cursor-pointer disabled:opacity-50"
                  >
                    <SolarIcon name="trash-bin-trash" size={14} />
                    Clear unassigned
                  </button>
                  {combined.length > 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        setUnassignedTab('all');
                        setUnassignedSearch('');
                        setUnassignedModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-accent hover:border-accent cursor-pointer"
                    >
                      <span>See all ({combined.length})</span>
                      <SolarIcon name="arrow-right" size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-line rounded-xl border border-line bg-elevated/40 overflow-hidden">
                {previewItems.map((item) => (
                  <div
                    key={item.key}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-elevated/70 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-surface border border-line text-[10px] font-semibold text-accent shrink-0">
                        {item.roleBadge}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">{item.title}</div>
                        <div className="text-[11px] text-muted truncate">{item.meta}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setAssignTarget(item.target)}
                        className="px-2.5 py-1.5 rounded-lg bg-accent text-white text-[11px] font-medium hover:bg-accent-hover cursor-pointer"
                      >
                        Assign
                      </button>
                      <button
                        type="button"
                        title="Clear this unassigned alert"
                        aria-label={`Clear ${item.title}`}
                        disabled={clearingUnassigned}
                        onClick={() =>
                          handleClearItems({
                            items: [{ scopeType: item.scopeType, scopeId: item.scopeId }],
                          })
                        }
                        className="w-7 h-7 rounded-lg border border-line bg-surface flex items-center justify-center text-muted hover:text-danger hover:border-danger/40 cursor-pointer"
                      >
                        <SolarIcon name="close-circle" size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {combined.length > 5 && (
                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <span className="text-muted">Showing top 5 prioritized of {combined.length} unassigned roles</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUnassignedTab('all');
                      setUnassignedSearch('');
                      setUnassignedModalOpen(true);
                    }}
                    className="font-semibold text-accent hover:underline cursor-pointer"
                  >
                    See all {combined.length} unassigned →
                  </button>
                </div>
              )}
            </div>

            {/* See All Unassigned Roles Modal */}
            <Modal
              open={unassignedModalOpen}
              onClose={() => setUnassignedModalOpen(false)}
              title={`All Unassigned Roles (${combined.length})`}
              description="Organized by role level. Assign a manager with a temporary password or clear items you do not need flagged."
              size="lg"
              footer={
                <div className="w-full flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={clearingUnassigned || modalItems.length === 0}
                    onClick={() =>
                      handleClearItems(
                        unassignedTab === 'all' && !unassignedSearch.trim()
                          ? { clearAll: true }
                          : {
                              items: modalItems.map((m) => ({ scopeType: m.scopeType, scopeId: m.scopeId })),
                            }
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-danger/40 text-xs font-medium text-danger hover:bg-danger/10 cursor-pointer disabled:opacity-50"
                  >
                    <SolarIcon name="trash-bin-trash" size={14} />
                    {unassignedTab === 'all' && !unassignedSearch.trim()
                      ? `Clear all (${combined.length})`
                      : `Clear shown (${modalItems.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnassignedModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              }
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${combined.length})` },
                      { id: 'enterprise', label: `Head Offices (${unassigned.enterprises.length})` },
                      { id: 'brand', label: `Brands (${unassigned.brands.length})` },
                      { id: 'branch', label: `Branches (${unassigned.branches.length})` },
                      { id: 'listing', label: `Businesses (${unassigned.listings.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setUnassignedTab(t.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                        unassignedTab === t.id
                          ? 'bg-accent text-white'
                          : 'bg-elevated border border-line text-muted hover:text-ink'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <SolarIcon name="magnifer" size={15} className="text-muted absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={unassignedSearch}
                    onChange={(e) => setUnassignedSearch(e.target.value)}
                    placeholder="Filter unassigned brands, branches, businesses, or enterprises..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-elevated border border-line text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="max-h-[380px] overflow-y-auto divide-y divide-line rounded-xl border border-line">
                  {modalItems.length === 0 ? (
                    <div className="p-8 text-center text-xs text-muted">
                      No unassigned roles match this category or search.
                    </div>
                  ) : (
                    modalItems.map((item) => (
                      <div
                        key={item.key}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-elevated/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-elevated border border-line text-[10px] font-semibold text-accent">
                              {item.roleBadge}
                            </span>
                            <span className="text-xs font-semibold text-ink truncate">{item.title}</span>
                          </div>
                          <div className="text-[11px] text-muted mt-0.5 truncate">{item.meta}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setUnassignedModalOpen(false);
                              setAssignTarget(item.target);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                          >
                            Assign
                          </button>
                          <button
                            type="button"
                            title="Clear this unassigned alert"
                            disabled={clearingUnassigned}
                            onClick={() =>
                              handleClearItems({
                                items: [{ scopeType: item.scopeType, scopeId: item.scopeId }],
                              })
                            }
                            className="w-8 h-8 rounded-lg border border-line bg-surface flex items-center justify-center text-muted hover:text-danger hover:border-danger/40 cursor-pointer"
                          >
                            <SolarIcon name="close-circle" size={15} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </Modal>
          </>
        );
      })()}

      {/* Filters Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 mb-5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <SolarIcon
              name="magnifer"
              size={17}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, role, or assigned scope..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-surface border border-line text-ink placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>
          {!scopedEnterpriseId && !scopedBrandId && (
            <select
              aria-label="Filter administrators by enterprise type"
              value={enterpriseTypeFilter}
              onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
              className="h-10 px-3 text-xs rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-accent"
            >
              <option value="all">All Enterprise Types</option>
              <option value="holding_group">Holding Groups</option>
              <option value="single_enterprise">Single Enterprises</option>
              <option value="platform">Platform-Wide</option>
            </select>
          )}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto">
          {(['all', 'active', 'pending_activation', 'suspended'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface text-muted border-line hover:text-ink'
              }`}
            >
              {st === 'all'
                ? 'All Accounts'
                : st === 'pending_activation'
                ? 'Pending Activation'
                : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchAdministrators} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="users-group-two-rounded"
          title="No administrators match your filters"
          description="Try broadening your search query or invite a new scoped administrator."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Administrator</th>
                  <th className="py-3.5 px-4">Role & Scoped Assignments</th>
                  <th className="py-3.5 px-4">Account Status</th>
                  <th className="py-3.5 px-4">Onboarding</th>
                  <th className="py-3.5 px-4">Last Active</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filtered.map((adm) => {
                  const primary = adm.primaryAssignment;
                  const isSelf = adm.id === user?.id;
                  const revokableAssignment = adm.assignments.find((a) => a.role !== 'super_admin' && a.status === 'active');

                  return (
                    <tr
                      key={adm.id}
                      onClick={() => setDetailUser(adm)}
                      className="hover:bg-elevated/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-ink">{adm.fullName}</div>
                        <div className="text-xs text-muted font-mono-data mt-0.5">{adm.email}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        {primary ? (
                          <RoleIconLabel role={primary.role} size={15} />
                        ) : (
                          <span className="text-xs text-muted">No active assignment</span>
                        )}
                        <div className="text-xs text-muted mt-0.5 truncate max-w-[240px]">
                          {adm.assignments.length > 0
                            ? adm.assignments.map((a) => a.scopeName).join(' · ')
                            : 'Unassigned'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={adm.accountStatus} />
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={adm.invitationStatus} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted tabular-nums">
                        {formatDateTime(adm.lastActiveAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <ActionMenu
                          ariaLabel={`Actions for ${adm.fullName}`}
                          items={[
                            {
                              label: 'View Profile & Scope',
                              icon: 'user-id',
                              onClick: () => setDetailUser(adm),
                            },
                            ...(hasPerm('user.assign_role') && !adm.assignments.some((a) => a.role === 'super_admin')
                              ? [
                                  {
                                    label: 'Assign Another Brand / Branch / Business',
                                    icon: 'add-circle',
                                    onClick: () => {
                                      setGrantUser(adm);
                                      setGrantRole(
                                        adm.primaryAssignment?.role === 'branch_manager'
                                          ? 'branch_manager'
                                          : 'brand_admin'
                                      );
                                      setGrantScopeId('');
                                    },
                                  },
                                ]
                              : []),
                            {
                              label: 'Regenerate Temporary Password',
                              icon: 'key-minimalistic',
                              disabled: adm.accountStatus !== 'pending_activation' || !hasPerm('user.invite'),
                              disabledReason: 'Only available for accounts awaiting first-login activation.',
                              onClick: () => handleRegenerateCredential(adm),
                            },
                            ...(revokableAssignment && hasPerm('user.revoke')
                              ? [
                                  {
                                    label: `Revoke "${revokableAssignment.scopeName}" Access`,
                                    icon: 'link-broken',
                                    dividerBefore: true,
                                    onClick: () =>
                                      setRevokeTarget({
                                        user: adm,
                                        assignmentId: revokableAssignment.id,
                                        role: revokableAssignment.role,
                                        scopeName: revokableAssignment.scopeName,
                                      }),
                                  },
                                ]
                              : []),
                            ...(isSuperAdmin && hasPerm('user.suspend')
                              ? [
                                  {
                                    label:
                                      adm.accountStatus === 'suspended' ? 'Restore Account' : 'Suspend Account',
                                    icon: adm.accountStatus === 'suspended' ? 'check-circle' : 'forbidden-circle',
                                    destructive: adm.accountStatus !== 'suspended',
                                    disabled: isSelf,
                                    disabledReason: 'You cannot suspend your own active account.',
                                    dividerBefore: !revokableAssignment,
                                    onClick: () => setSuspendTarget(adm),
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

      {/* Administrator Detail Modal */}
      <Modal
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        title={detailUser?.fullName || 'Administrator'}
        description={detailUser?.email}
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setDetailUser(null)}
            className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
          >
            Close
          </button>
        }
      >
        {detailUser && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-4 pb-4 border-b border-line">
              <div>
                <p className="text-xs text-muted">Job Title</p>
                <p className="mt-1 font-medium text-ink">{detailUser.jobTitle || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Account Status</p>
                <div className="mt-1">
                  <StatusIndicator status={detailUser.accountStatus} />
                </div>
              </div>
              <div>
                <p className="text-xs text-muted">MFA Security</p>
                <p className="mt-1 font-medium text-ink">
                  {detailUser.mfaEnabled ? 'Enabled' : 'Not configured'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Created</p>
                <p className="mt-1 text-ink tabular-nums">{formatDateShort(detailUser.createdAt)}</p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-semibold text-muted uppercase tracking-wider">
                  Active Scoped Role Assignments ({detailUser.assignments.length})
                </h3>
                {hasPerm('user.assign_role') && !detailUser.assignments.some((a) => a.role === 'super_admin') && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailUser;
                      setDetailUser(null);
                      setGrantUser(target);
                      setGrantRole(
                        target.primaryAssignment?.role === 'branch_manager' ? 'branch_manager' : 'brand_admin'
                      );
                      setGrantScopeId('');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    <SolarIcon name="add-circle" size={14} />
                    Assign Another Brand / Branch
                  </button>
                )}
              </div>
              <div className="space-y-2.5">
                {detailUser.assignments.map((asg) => (
                  <div
                    key={asg.id}
                    className="p-3.5 rounded-xl bg-elevated border border-line flex items-start justify-between gap-3"
                  >
                    <div>
                      <RoleIconLabel role={asg.role} size={16} />
                      <p className="text-xs text-muted mt-1">
                        Scope: <span className="text-ink font-medium">{asg.scopeName}</span> ({asg.scopeType})
                      </p>
                      <p className="text-xs text-muted mt-1 tabular-nums">
                        {asg.permissions.length} granted permissions
                      </p>
                    </div>
                    {asg.role !== 'super_admin' && hasPerm('user.revoke') && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailUser(null);
                          setRevokeTarget({
                            user: detailUser,
                            assignmentId: asg.id,
                            role: asg.role,
                            scopeName: asg.scopeName,
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-line text-muted hover:text-danger hover:border-danger/40 transition-colors cursor-pointer"
                      >
                        Revoke Scope
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* One-time Temporary Credential Reveal Modal */}
      <Modal
        open={Boolean(tempCredReveal)}
        onClose={() => setTempCredReveal(null)}
        title="One-Time Temporary Password"
        description="Save or send securely now. For security, this password is stored as a hash and cannot be viewed again."
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => setTempCredReveal(null)}
            className="px-4 py-2 text-xs font-medium rounded-xl bg-ink text-surface hover:opacity-90 cursor-pointer"
          >
            I Have Saved This Password
          </button>
        }
      >
        {tempCredReveal && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">Recipient</span>
                <span className="font-medium text-ink">{tempCredReveal.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Email</span>
                <span className="font-mono-data text-xs text-ink">{tempCredReveal.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Expires</span>
                <span className="text-xs text-ink tabular-nums">{formatDateTime(tempCredReveal.expiresAt)}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-accent/40 bg-accent/5">
              <p className="text-xs font-medium text-muted mb-1.5">Temporary Onboarding Password</p>
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono-data text-base font-semibold text-ink tracking-wide select-all">
                  {tempCredReveal.temporaryCredential}
                </code>
                <button
                  type="button"
                  onClick={() => copyCredential(tempCredReveal.temporaryCredential)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                >
                  <SolarIcon name={copiedCred ? 'check-circle' : 'copy'} size={14} />
                  <span>{copiedCred ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
            <p className="text-xs text-muted leading-relaxed">{tempCredReveal.note}</p>
          </div>
        )}
      </Modal>

      {/* Confirm Revoke Scoped Assignment Modal */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke Scoped Role Assignment"
        description="This removes only the specific scope assignment. The user's underlying account and any other assignments remain intact."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRevokeTarget(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={revokeBusy}
              onClick={handleConfirmRevokeAssignment}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-danger text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {revokeBusy ? 'Revoking...' : 'Confirm Revoke Assignment'}
            </button>
          </>
        }
      >
        {revokeTarget && (
          <div className="text-sm text-ink space-y-2">
            <p>
              Revoke <span className="font-semibold">{ROLE_LABELS[revokeTarget.role]}</span> access for{' '}
              <span className="font-semibold">{revokeTarget.user.fullName}</span> on{' '}
              <span className="font-semibold">{revokeTarget.scopeName}</span>?
            </p>
            <p className="text-xs text-muted">
              An audit entry and notification email will be recorded immediately.
            </p>
          </div>
        )}
      </Modal>

      {/* Confirm Suspend / Restore Platform Account Modal */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={
          suspendTarget?.accountStatus === 'suspended'
            ? 'Restore Administrator Account'
            : 'Suspend Administrator Account'
        }
        description={
          suspendTarget?.accountStatus === 'suspended'
            ? 'Restoring this account allows the administrator to sign in again with their active assignments.'
            : 'Suspending immediately signs out all active sessions and blocks sign-in across every workspace.'
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSuspendTarget(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={suspendBusy}
              onClick={handleConfirmSuspendToggle}
              className={`px-4 py-2 text-xs font-medium rounded-xl text-white hover:opacity-95 disabled:opacity-50 cursor-pointer ${
                suspendTarget?.accountStatus === 'suspended' ? 'bg-success' : 'bg-danger'
              }`}
            >
              {suspendBusy
                ? 'Processing...'
                : suspendTarget?.accountStatus === 'suspended'
                ? 'Confirm Restore'
                : 'Confirm Suspend'}
            </button>
          </>
        }
      >
        {suspendTarget && (
          <p className="text-sm text-ink">
            {suspendTarget.accountStatus === 'suspended'
              ? `Restore platform access for ${suspendTarget.fullName} (${suspendTarget.email})?`
              : `Suspend ${suspendTarget.fullName} (${suspendTarget.email})?`}
          </p>
        )}
      </Modal>
      <AssignManagerModal
        target={assignTarget}
        existingAdmins={items}
        onClose={() => setAssignTarget(null)}
      />

      {/* Assign Another Brand / Branch / Business Modal */}
      <Modal
        open={Boolean(grantUser)}
        onClose={() => setGrantUser(null)}
        title="Assign Another Brand, Branch, or Business"
        description={
          grantUser
            ? `Grant ${grantUser.fullName} management of an additional operation. They can switch between operations using the top dropdown.`
            : undefined
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setGrantUser(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={grantBusy || !grantScopeId}
              onClick={async () => {
                if (!grantUser || !grantScopeId) return;
                setGrantBusy(true);
                const scopeTypeMap: Record<typeof grantRole, 'brand' | 'branch' | 'listing' | 'enterprise'> = {
                  brand_admin: 'brand',
                  branch_manager: 'branch',
                  listing_manager: 'listing',
                  enterprise_head_office_admin: 'enterprise',
                };
                try {
                  await apiRequest('/role-assignments/assign', {
                    method: 'POST',
                    body: {
                      role: grantRole,
                      scopeType: scopeTypeMap[grantRole],
                      scopeId: grantScopeId,
                      existingUserId: grantUser.id,
                      issueTemporaryPassword: false,
                    },
                  });
                  pushToast(
                    'success',
                    'Additional operation granted',
                    `${grantUser.fullName} can now switch between all assigned brands, branches, and businesses.`
                  );
                  setGrantUser(null);
                  bumpDataVersion();
                } catch (err: any) {
                  pushToast('error', 'Unable to assign role', err?.message || 'Assignment failed.');
                } finally {
                  setGrantBusy(false);
                }
              }}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-accent text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {grantBusy ? 'Assigning...' : 'Grant Operation Access'}
            </button>
          </>
        }
      >
        {grantUser && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-elevated border border-line">
              <div className="font-semibold text-ink">{grantUser.fullName}</div>
              <div className="text-muted mt-0.5">
                Current assignments: {grantUser.assignments.map((a) => `${a.scopeName} (${ROLE_LABELS[a.role]})`).join(' · ') || 'None'}
              </div>
            </div>

            <div>
              <label className="block font-medium text-ink mb-1">Role Type</label>
              <select
                value={grantRole}
                onChange={(e) => {
                  setGrantRole(e.target.value as any);
                  setGrantScopeId('');
                }}
                className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              >
                <option value="brand_admin">Brand Manager / Brand Admin</option>
                <option value="branch_manager">Branch Manager</option>
                <option value="listing_manager">Business / Venue Manager</option>
                <option value="enterprise_head_office_admin">Head Office Admin</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-ink mb-1">
                Select {grantRole === 'brand_admin' ? 'Brand' : grantRole === 'branch_manager' ? 'Branch' : grantRole === 'listing_manager' ? 'Business / Listing' : 'Enterprise Head Office'} *
              </label>
              <select
                value={grantScopeId}
                onChange={(e) => setGrantScopeId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              >
                <option value="">Choose target operation...</option>
                {grantRole === 'brand_admin' &&
                  (assignableScopes?.brands || []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.enterprise_name})
                    </option>
                  ))}
                {grantRole === 'branch_manager' &&
                  (assignableScopes?.branches || []).map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name} — {br.city} ({br.enterprise_name})
                    </option>
                  ))}
                {grantRole === 'listing_manager' &&
                  (assignableScopes?.listings || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.brand_name || l.enterprise_name || l.category})
                    </option>
                  ))}
                {grantRole === 'enterprise_head_office_admin' &&
                  (assignableScopes?.enterprises || []).map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.head_office_name} ({ent.name})
                    </option>
                  ))}
              </select>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
