import React, { useEffect, useState } from 'react';
import { apiRequest, ApiError } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { ErrorBanner, Modal, formatDateTime } from '../ui/Primitives';
import { SolarIcon } from '../ui/SolarIcon';
import type { RoleType, ScopeType, UserProfile } from '../../types/domain';

export interface AssignTarget {
  role: Exclude<RoleType, 'super_admin'>;
  scopeType: Exclude<ScopeType, 'platform'>;
  scopeId: string;
  scopeName: string;
  subtitle?: string;
}

function generateTempPasswordClient(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MRD-${seg(4)}-${seg(4)}`;
}

const ROLE_DISPLAY: Record<string, string> = {
  enterprise_head_office_admin: 'Head Office Admin',
  brand_admin: 'Brand Admin',
  listing_manager: 'Venue / Listing Manager',
  branch_manager: 'Branch Manager',
};

/**
 * Modal for assigning either a newly created manager (issuing a hashed one-time temporary password)
 * or an existing administrator to an unassigned enterprise, brand, branch, or venue.
 */
export const AssignManagerModal: React.FC<{
  target: AssignTarget | null;
  existingAdmins?: UserProfile[];
  onClose: () => void;
  onAssigned?: () => void;
}> = ({ target, existingAdmins = [], onClose, onAssigned }) => {
  const { pushToast, bumpDataVersion } = useApp();
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [existingUserId, setExistingUserId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251 91 100 0000');
  const [jobTitle, setJobTitle] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateTempPasswordClient());
  const [showPw, setShowPw] = useState(true);
  const [issueTempPwForExisting, setIssueTempPwForExisting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    fullName: string;
    email: string;
    temporaryCredential: string | null;
    expiresAt: string;
    scopeName: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!target) return;
    setError(null);
    setResult(null);
    setCopied(false);
    setMode(existingAdmins.length > 0 ? 'new' : 'new');
    const firstExisting = existingAdmins[0];
    setExistingUserId(firstExisting?.id || '');
    setIssueTempPwForExisting(firstExisting?.accountStatus === 'pending_activation');
    setFullName('');
    setEmail('');
    setJobTitle(`${target.scopeName} ${ROLE_DISPLAY[target.role] || 'Manager'}`);
    setTempPassword(generateTempPasswordClient());
  }, [target, existingAdmins]);

  if (!target) return null;

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'new' && (!fullName.trim() || !email.includes('@'))) {
      setError('Please enter a full name and valid work email.');
      return;
    }
    if (mode === 'existing' && !existingUserId) {
      setError('Please select an administrator account.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{
        administrator: UserProfile;
        temporaryCredential: string | null;
        expiresAt: string;
        scopeName: string;
      }>('/role-assignments/assign', {
        method: 'POST',
        body: {
          role: target.role,
          scopeType: target.scopeType,
          scopeId: target.scopeId,
          ...(mode === 'existing'
            ? {
                existingUserId,
                issueTemporaryPassword: issueTempPwForExisting,
                ...(issueTempPwForExisting ? { temporaryPassword: tempPassword.trim() } : {}),
              }
            : {
                fullName: fullName.trim(),
                email: email.trim(),
                phone: phone.trim(),
                jobTitle: jobTitle.trim(),
                temporaryPassword: tempPassword.trim(),
                issueTemporaryPassword: true,
              }),
        },
      });
      setResult({
        fullName: res.administrator.fullName,
        email: res.administrator.email,
        temporaryCredential: res.temporaryCredential,
        expiresAt: res.expiresAt,
        scopeName: res.scopeName,
      });
      pushToast('success', `${res.administrator.fullName} assigned`, `Assigned as ${ROLE_DISPLAY[target.role]} for ${target.scopeName}.`);
      bumpDataVersion();
      onAssigned?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete manager assignment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={result ? 'Manager Assigned' : `Assign ${ROLE_DISPLAY[target.role] || 'Manager'}`}
      description={
        result
          ? `${result.fullName} now manages ${result.scopeName}.`
          : target.subtitle || `Assign a manager with a temporary password to ${target.scopeName}.`
      }
      size="md"
      footer={
        result ? (
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
          >
            Done
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="assign-manager-form"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Assigning...' : 'Assign & Issue Credentials'}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-success/10 border border-success/30 text-success flex items-start gap-2.5">
            <SolarIcon name="check-circle" active size={18} className="shrink-0 mt-0.5" />
            <div>
              <strong>{result.fullName}</strong> ({result.email}) is now assigned to <strong>{result.scopeName}</strong>.
            </div>
          </div>

          {result.temporaryCredential ? (
            <div className="p-4 rounded-xl bg-elevated border border-accent/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink">One-Time Temporary Password</span>
                <span className="text-[11px] text-muted">Expires {formatDateTime(result.expiresAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-surface border border-line">
                <code className="font-mono text-sm font-semibold text-ink select-all">{result.temporaryCredential}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(result.temporaryCredential || '');
                    setCopied(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer"
                >
                  <SolarIcon name={copied ? 'check-circle' : 'copy'} size={14} />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-muted">Share this temporary password securely for first-time activation.</p>
            </div>
          ) : (
            <p className="text-muted p-3 rounded-xl bg-elevated border border-line">
              This existing active administrator can immediately switch into {result.scopeName}.
            </p>
          )}
        </div>
      ) : (
        <form id="assign-manager-form" onSubmit={handleAssign} className="space-y-4">
          {error && <ErrorBanner message={error} />}

          {existingAdmins.length > 0 && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-elevated border border-line">
              <button
                type="button"
                onClick={() => setMode('new')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  mode === 'new' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
                }`}
              >
                New Manager + Temp Password
              </button>
              <button
                type="button"
                onClick={() => setMode('existing')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  mode === 'existing' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
                }`}
              >
                Assign Existing Admin ({existingAdmins.length})
              </button>
            </div>
          )}

          {mode === 'existing' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Select Administrator *</label>
                <select
                  value={existingUserId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setExistingUserId(nextId);
                    const picked = existingAdmins.find((a) => a.id === nextId);
                    setIssueTempPwForExisting(picked?.accountStatus === 'pending_activation');
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                >
                  {existingAdmins.map((u) => {
                    const currentScopes = u.assignments.map((a) => a.scopeName).join(', ');
                    return (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.email}) — {u.accountStatus === 'pending_activation' ? 'Pending' : u.assignments.length === 0 ? 'Unassigned' : currentScopes}
                      </option>
                    );
                  })}
                </select>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={issueTempPwForExisting}
                  onChange={(e) => setIssueTempPwForExisting(e.target.checked)}
                  className="w-4 h-4 accent-[#D65D38]"
                />
                <span>Issue a fresh temporary password (if pending activation)</span>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Full Name *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Selamawit Bekele"
                  className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Work Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="manager@demo.enterprise.local"
                  className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Job Title</label>
                <input
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
            </div>
          )}

          {(mode === 'new' || issueTempPwForExisting) && (
            <div className="p-3.5 rounded-xl bg-elevated border border-line space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-ink">Temporary Password *</label>
                <button
                  type="button"
                  onClick={() => setTempPassword(generateTempPasswordClient())}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-line text-[11px] font-medium text-ink hover:border-accent cursor-pointer"
                >
                  <SolarIcon name="restart" size={13} />
                  Generate
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-10 rounded-xl bg-surface border border-line text-sm font-mono text-ink"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2 top-1.5 w-7 h-7 flex items-center justify-center text-muted hover:text-ink cursor-pointer"
                >
                  <SolarIcon name={showPw ? 'eye-closed' : 'eye'} size={16} />
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
};

