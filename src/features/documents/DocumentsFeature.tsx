import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { apiRequest } from '../../services/api';
import { useApp } from '../../app/providers/AppContext';
import { SolarIcon } from '../../components/ui/SolarIcon';
import {
  ActionMenu,
  DocumentDropzone,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
  formatBytes,
  formatDateShort,
  type DroppedFilePayload,
} from '../../components/ui/Primitives';
import type { DocumentRecord, Enterprise } from '../../types/domain';

const DOC_CATEGORIES: DocumentRecord['category'][] = [
  'Enterprise Contract',
  'Legal Documents',
  'Brand Documents',
  'Branch Documents',
  'Enterprise Documents',
  'Subscription Documents',
];

function iconForMime(mime: string): string {
  if (mime.includes('pdf')) return 'document-text';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return 'chart-square';
  if (mime.includes('image')) return 'gallery';
  return 'file-text';
}

function defaultNextYearIso(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

// ============================================================
// DEDICATED UPLOAD CONTRACT PAGE (/platform/documents/new or /enterprise/:id/documents/new)
// ============================================================

export const DocumentUploadPage: React.FC<{ scopedEnterpriseId?: string }> = ({ scopedEnterpriseId }) => {
  const { user, navigate, pushToast, bumpDataVersion } = useApp();
  const isSuperAdmin = Boolean(user?.assignments.some((a) => a.role === 'super_admin'));

  const [enterprises, setEnterprises] = useState<Enterprise[]>([]);
  const [entTypeFilter, setEntTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentRecord['category']>('Enterprise Contract');
  const [enterpriseId, setEnterpriseId] = useState(scopedEnterpriseId || '');
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(defaultNextYearIso);
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<DroppedFilePayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiRequest<{ items: Enterprise[] }>('/enterprises')
      .then((res) => {
        setEnterprises(res.items);
        if (!scopedEnterpriseId && res.items[0]) setEnterpriseId(res.items[0].id);
      })
      .catch(() => {});
  }, [isSuperAdmin, scopedEnterpriseId]);

  const backRoute = scopedEnterpriseId ? `/enterprise/${scopedEnterpriseId}/documents` : '/platform/documents';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Please enter a clear contract title before uploading.');
      return;
    }
    if (!file) {
      setError('Please drag and drop a signed contract file (or select one from your computer).');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/documents', {
        method: 'POST',
        body: {
          title: title.trim(),
          fileName: file.fileName,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
          fileHeaderBase64: file.fileHeaderBase64,
          category,
          enterpriseId: scopedEnterpriseId || enterpriseId || null,
          effectiveDate,
          expiryDate,
          contentPreview: notes.trim() || undefined,
        },
      });
      pushToast('success', 'Contract uploaded (Version 1)', `"${title.trim()}" is now stored in the contract vault.`);
      bumpDataVersion();
      navigate(backRoute);
    } catch (err: any) {
      setError(err?.message || 'We could not upload that contract right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <button
        type="button"
        onClick={() => navigate(backRoute)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink mb-4 cursor-pointer"
      >
        <SolarIcon name="arrow-left" size={15} />
        <span>Back to Contracts & Documents</span>
      </button>

      <PageHeader
        kicker="Contract Vault · Version 1"
        title="Upload Enterprise Contract"
        subtitle="Drop a signed PDF, Word, or Excel agreement to store Version 1 with automatic renewal tracking."
      />

      <form onSubmit={handleSubmit} className="bg-surface border border-line rounded-2xl p-6 space-y-6">
        {error && <ErrorBanner message={error} />}

        <DocumentDropzone
          file={file}
          onFileSelected={(payload) => {
            setError(null);
            setFile(payload);
            if (!title.trim()) {
              setTitle(payload.fileName.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '));
            }
          }}
          onClear={() => setFile(null)}
          onError={(msg) => setError(msg)}
          label="Drop your Version 1 contract here"
          sampleName="Enterprise_Master_Agreement_v1.pdf"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-ink mb-1.5">Contract Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Master Enterprise Governance Contract"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Document Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentRecord['category'])}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            >
              {DOC_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {isSuperAdmin && !scopedEnterpriseId && (
            <>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Enterprise Type</label>
                <select
                  aria-label="Filter enterprises by enterprise type"
                  value={entTypeFilter}
                  onChange={(e) => {
                    const nextType = e.target.value as 'all' | 'holding_group' | 'single_enterprise';
                    setEntTypeFilter(nextType);
                    const matching = enterprises.filter((ent) => nextType === 'all' || ent.type === nextType);
                    if (matching[0]) setEnterpriseId(matching[0].id);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                >
                  <option value="all">All Enterprise Types</option>
                  <option value="holding_group">Holding Groups</option>
                  <option value="single_enterprise">Single Enterprises</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1.5">Enterprise</label>
                <select
                  value={enterpriseId}
                  onChange={(e) => setEnterpriseId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
                >
                  <option value="">Platform-wide</option>
                  {enterprises
                    .filter((ent) => entTypeFilter === 'all' || ent.type === entTypeFilter)
                    .map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.displayName} ({ent.type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'})
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Effective Date</label>
            <input
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Contract Renewal / Expiry Date</label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-ink mb-1.5">Contract Summary Notes</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key commercial terms, capacity clauses, or compliance milestones..."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-line">
          <button
            type="button"
            onClick={() => navigate(backRoute)}
            className="px-4 py-2.5 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-xs font-medium rounded-xl bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Verifying & Storing...' : 'Save Contract (Version 1)'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================
// CONTRACTS & DOCUMENTS CENTER (VERSION 1 -> VERSION 2 RENEWALS)
// ============================================================

export const DocumentsFeature: React.FC<{
  scopedEnterpriseId?: string;
  title?: string;
  subtitle?: string;
}> = ({
  scopedEnterpriseId,
  title = 'Contracts & Document Center',
  subtitle = 'Enterprise creation contracts stored as Version 1, with full Version 2 renewal tracking when enterprise terms approach expiry.',
}) => {
  const { hasPerm, navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<'all' | DocumentRecord['category']>('all');
  const [enterpriseTypeFilter, setEnterpriseTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');
  const [search, setSearch] = useState('');

  // Detail & Version History Modal
  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);

  // Renew Contract Modal (Version N -> Version N+1)
  const [renewTarget, setRenewTarget] = useState<DocumentRecord | null>(null);
  const [renewFile, setRenewFile] = useState<DroppedFilePayload | null>(null);
  const [renewEffective, setRenewEffective] = useState(() => new Date().toISOString().slice(0, 10));
  const [renewExpiry, setRenewExpiry] = useState(defaultNextYearIso);
  const [renewNotes, setRenewNotes] = useState('');
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);

  // Archive Confirmation Modal
  const [archiveTarget, setArchiveTarget] = useState<DocumentRecord | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (category !== 'all') qs.set('category', category);
      if (scopedEnterpriseId) qs.set('enterpriseId', scopedEnterpriseId);
      const res = await apiRequest<{ items: DocumentRecord[] }>(`/documents?${qs.toString()}`);
      setDocs(res.items);
    } catch (err: any) {
      setError(err?.message || 'We could not load your contracts right now.');
    } finally {
      setLoading(false);
    }
  }, [category, scopedEnterpriseId]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs, dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (enterpriseTypeFilter !== 'all' && d.enterpriseType !== enterpriseTypeFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        (d.enterpriseName || '').toLowerCase().includes(q) ||
        d.uploadedByName.toLowerCase().includes(q)
      );
    });
  }, [docs, search, enterpriseTypeFilter]);

  const needsRenewalCount = docs.filter(
    (d) => d.contractStatus === 'expiring_soon' || d.contractStatus === 'expired'
  ).length;
  const multiVersionCount = docs.filter((d) => d.version >= 2).length;
  const masterContractsCount = docs.filter((d) => d.category === 'Enterprise Contract').length;

  const openRenewModal = (doc: DocumentRecord) => {
    setRenewTarget(doc);
    setRenewFile(null);
    setRenewEffective(new Date().toISOString().slice(0, 10));
    setRenewExpiry(defaultNextYearIso());
    setRenewNotes(`Renewed agreement extending ${doc.enterpriseName || 'enterprise'} term for 12 months.`);
    setRenewError(null);
  };

  const handleRenewSubmit = async () => {
    if (!renewTarget) return;
    setRenewError(null);
    if (!renewFile) {
      setRenewError('Please drop or choose the renewed contract file before saving.');
      return;
    }
    setRenewBusy(true);
    try {
      const nextVer = renewTarget.version + 1;
      await apiRequest(`/documents/${renewTarget.id}/renew`, {
        method: 'POST',
        body: {
          fileName: renewFile.fileName,
          mimeType: renewFile.mimeType,
          sizeBytes: renewFile.sizeBytes,
          fileHeaderBase64: renewFile.fileHeaderBase64,
          effectiveDate: renewEffective,
          expiryDate: renewExpiry,
          notes: renewNotes.trim(),
        },
      });
      pushToast(
        'success',
        `Contract renewed to Version ${nextVer}`,
        `Version ${renewTarget.version} is preserved in history and Version ${nextVer} is now active.`
      );
      setRenewTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      setRenewError(err?.message || 'We could not save the renewed contract.');
    } finally {
      setRenewBusy(false);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!archiveTarget) return;
    setArchiveBusy(true);
    try {
      await apiRequest(`/documents/${archiveTarget.id}/archive`, { method: 'POST' });
      pushToast('success', 'Document archived', `"${archiveTarget.title}" was moved to the archive.`);
      setArchiveTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Could not archive document', err?.message);
    } finally {
      setArchiveBusy(false);
    }
  };

  const uploadRoute = scopedEnterpriseId ? `/enterprise/${scopedEnterpriseId}/documents/new` : '/platform/documents/new';

  return (
    <div>
      <PageHeader
        kicker="Contract Lifecycle Vault"
        title={title}
        subtitle={subtitle}
        action={
          hasPerm('document.upload') ? (
            <button
              type="button"
              onClick={() => navigate(uploadRoute)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-white text-sm font-medium hover:opacity-95 transition-opacity cursor-pointer"
            >
              <SolarIcon name="cloud-upload" active size={18} />
              <span>Upload Contract</span>
            </button>
          ) : undefined
        }
      />

      {/* Contract Lifecycle KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Enterprise Contracts</p>
          <p className="mt-1 font-editorial text-3xl text-ink tabular-nums">{masterContractsCount}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Renewals Needed</p>
          <p className="mt-1 font-editorial text-3xl text-warning tabular-nums">{needsRenewalCount}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Renewed (Version 2+)</p>
          <p className="mt-1 font-editorial text-3xl text-success tabular-nums">{multiVersionCount}</p>
        </div>
        <div className="bg-surface border border-line rounded-2xl p-4">
          <p className="text-xs text-muted">Total Vault Files</p>
          <p className="mt-1 font-editorial text-3xl text-ink tabular-nums">{docs.length}</p>
        </div>
      </div>

      {/* Renewal Attention Banner when contracts are expiring or expired */}
      {needsRenewalCount > 0 && hasPerm('document.upload') && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-5 p-4 rounded-2xl border border-warning/35 bg-warning/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <SolarIcon name="document-add" active size={20} className="text-warning mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-ink">
                {needsRenewalCount} enterprise {needsRenewalCount === 1 ? 'contract is' : 'contracts are'} ending soon or expired
              </p>
              <p className="text-xs text-muted mt-0.5">
                Upload a renewed contract to automatically advance from Version 1 to Version 2 while keeping Version 1 on file.
              </p>
            </div>
          </div>
        </motion.div>
      )}

      {/* Category Filter + Search */}
      <div className="space-y-3 mb-5">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`px-3.5 py-2 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors cursor-pointer ${
              category === 'all'
                ? 'bg-ink text-surface border-ink'
                : 'bg-surface text-muted border-line hover:text-ink'
            }`}
          >
            All Documents
          </button>
          {DOC_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface text-muted border-line hover:text-ink'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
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
              placeholder="Search contract title, enterprise, or filename..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-surface border border-line text-ink placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>
          {!scopedEnterpriseId && (
            <select
              aria-label="Filter documents by enterprise type"
              value={enterpriseTypeFilter}
              onChange={(e) => setEnterpriseTypeFilter(e.target.value as any)}
              className="h-10 px-3.5 text-xs rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-accent"
            >
              <option value="all">All Enterprise Types</option>
              <option value="holding_group">Holding Groups</option>
              <option value="single_enterprise">Single Enterprises</option>
            </select>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDocs} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="folder-with-files"
          title="No contracts match your filter"
          description="Enterprise creation contracts appear here automatically as Version 1, or you can upload a new contract now."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Contract & File</th>
                  <th className="py-3.5 px-4">Enterprise</th>
                  <th className="py-3.5 px-4">Version</th>
                  <th className="py-3.5 px-4">Term Expiry</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filtered.map((doc) => {
                  const needsRenewal = doc.contractStatus === 'expiring_soon' || doc.contractStatus === 'expired';
                  const versionCount = doc.versions?.length || doc.version;
                  return (
                    <tr
                      key={doc.id}
                      onClick={() => setPreviewDoc(doc)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3 max-w-[300px]">
                          <div className="w-9 h-9 rounded-lg bg-elevated border border-line flex items-center justify-center text-accent shrink-0">
                            <SolarIcon name={iconForMime(doc.mimeType)} active size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-ink truncate">{doc.title}</div>
                            <div className="text-xs text-muted font-mono-data truncate">{doc.fileName}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">
                        <div>{doc.enterpriseName || 'Platform-wide'}</div>
                        {doc.enterpriseType && (
                          <div className="text-[11px] text-muted">
                            {doc.enterpriseType === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-ink tabular-nums">
                          Version {doc.version}
                        </div>
                        <div className="text-[11px] text-muted">
                          {versionCount > 1 ? `v1 – v${doc.version} on file` : 'Initial contract'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted tabular-nums">
                        {formatDateShort(doc.expiryDate)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={doc.contractStatus} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {needsRenewal && hasPerm('document.upload') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRenewModal(doc);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:opacity-95 cursor-pointer"
                            >
                              Renew (v{doc.version + 1})
                            </button>
                          )}
                          <ActionMenu
                            ariaLabel={`Actions for ${doc.title}`}
                            items={[
                              {
                                label: `View Contract & Version History (${versionCount})`,
                                icon: 'history',
                                onClick: () => setPreviewDoc(doc),
                              },
                              ...(hasPerm('document.upload')
                                ? [
                                    {
                                      label: `Upload Renewed Contract (Version ${doc.version + 1})`,
                                      icon: 'cloud-upload',
                                      onClick: () => openRenewModal(doc),
                                    },
                                  ]
                                : []),
                              ...(hasPerm('document.archive')
                                ? [
                                    {
                                      label: 'Archive Contract',
                                      icon: 'archive-minimalistic',
                                      destructive: true,
                                      dividerBefore: true,
                                      onClick: () => setArchiveTarget(doc),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Contract Detail & Version History Modal (Shows Version 1, Version 2, etc.) */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || 'Contract Details'}
        description={`${previewDoc?.enterpriseName || 'Platform'} · Currently on Version ${previewDoc?.version || 1}`}
        size="lg"
        footer={
          <>
            {previewDoc && hasPerm('document.upload') && (
              <button
                type="button"
                onClick={() => {
                  const target = previewDoc;
                  setPreviewDoc(null);
                  openRenewModal(target);
                }}
                className="px-4 py-2 text-xs font-medium rounded-xl bg-accent text-white hover:opacity-95 cursor-pointer"
              >
                Upload Renewed Contract (Version {previewDoc.version + 1})
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreviewDoc(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Close
            </button>
          </>
        }
      >
        {previewDoc && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <p className="text-xs text-muted">Category</p>
                <p className="mt-0.5 font-medium text-ink">{previewDoc.category}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Active Version</p>
                <p className="mt-0.5 font-semibold text-accent tabular-nums">Version {previewDoc.version}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Term Expiry</p>
                <p className="mt-0.5 text-ink tabular-nums">{formatDateShort(previewDoc.expiryDate)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Contract Status</p>
                <div className="mt-0.5">
                  <StatusIndicator status={previewDoc.contractStatus} />
                </div>
              </div>
            </div>

            {/* Version Timeline showing Version 1 and Version 2 */}
            <div>
              <h3 className="text-xs font-semibold text-muted uppercase tracking-wider mb-3">
                Contract Version History ({(previewDoc.versions || [previewDoc]).length}{' '}
                {(previewDoc.versions || [previewDoc]).length === 1 ? 'version' : 'versions'})
              </h3>
              <div className="space-y-3">
                {(previewDoc.versions || [previewDoc])
                  .slice()
                  .sort((a, b) => b.version - a.version)
                  .map((ver) => (
                    <div
                      key={ver.id}
                      className={`p-4 rounded-xl border ${
                        ver.version === previewDoc.version
                          ? 'border-accent/40 bg-accent/[0.04]'
                          : 'border-line bg-canvas'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold text-ink tabular-nums">
                            Version {ver.version}
                          </span>
                          <span className="text-xs text-muted">
                            {ver.version === 1 ? 'Original Enterprise Creation Contract' : 'Renewed Contract Upload'}
                          </span>
                        </div>
                        <StatusIndicator status={ver.contractStatus} />
                      </div>
                      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div className="truncate">
                          <span className="text-muted">File: </span>
                          <span className="font-mono-data text-ink">{ver.fileName}</span>
                        </div>
                        <div>
                          <span className="text-muted">Size: </span>
                          <span className="text-ink tabular-nums">{formatBytes(ver.sizeBytes)}</span>
                        </div>
                        <div>
                          <span className="text-muted">Term: </span>
                          <span className="text-ink tabular-nums">
                            {formatDateShort(ver.effectiveDate)} → {formatDateShort(ver.expiryDate)}
                          </span>
                        </div>
                      </div>
                      {ver.contentPreview && (
                        <p className="mt-2.5 text-xs text-muted leading-relaxed">{ver.contentPreview}</p>
                      )}
                      <p className="mt-2 text-[11px] text-muted">
                        Uploaded by <span className="text-ink font-medium">{ver.uploadedByName}</span> on{' '}
                        {formatDateShort(ver.createdAt)}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Renew Contract Modal (Version 1 -> Version 2) with Animated Drag-and-Drop */}
      <Modal
        open={Boolean(renewTarget)}
        onClose={() => setRenewTarget(null)}
        title={`Renew Contract · Upload Version ${(renewTarget?.version || 1) + 1}`}
        description={`Previous Version ${renewTarget?.version || 1} for ${renewTarget?.enterpriseName || 'this enterprise'} will be preserved in version history.`}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenewTarget(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={renewBusy}
              onClick={handleRenewSubmit}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {renewBusy ? 'Uploading Renewal...' : `Save Renewed Contract (Version ${(renewTarget?.version || 1) + 1})`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {renewError && <ErrorBanner message={renewError} />}

          <DocumentDropzone
            file={renewFile}
            onFileSelected={(payload) => {
              setRenewError(null);
              setRenewFile(payload);
            }}
            onClear={() => setRenewFile(null)}
            onError={(msg) => setRenewError(msg)}
            label={`Drop renewed Version ${(renewTarget?.version || 1) + 1} contract`}
            sampleName={`${(renewTarget?.enterpriseName || 'Enterprise').replace(/\s+/g, '_')}_Contract_v${(renewTarget?.version || 1) + 1}_Renewed.pdf`}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">Renewal Effective Date</label>
              <input
                type="date"
                value={renewEffective}
                onChange={(e) => setRenewEffective(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">New Term Expiry Date</label>
              <input
                type="date"
                value={renewExpiry}
                onChange={(e) => setRenewExpiry(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1.5">Renewal Notes</label>
            <textarea
              rows={2}
              value={renewNotes}
              onChange={(e) => setRenewNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-canvas border border-line text-ink focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      </Modal>

      {/* Archive Confirmation Modal */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Archive Contract"
        description="Archived documents are removed from active views while staying preserved in the audit ledger."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-line bg-surface text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={archiveBusy}
              onClick={handleArchiveConfirm}
              className="px-4 py-2 text-xs font-medium rounded-xl bg-danger text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {archiveBusy ? 'Archiving...' : 'Confirm Archive'}
            </button>
          </>
        }
      >
        <p className="text-sm text-ink">
          Archive <span className="font-semibold">{archiveTarget?.title}</span>?
        </p>
      </Modal>
    </div>
  );
};
