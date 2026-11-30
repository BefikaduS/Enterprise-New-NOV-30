import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, downloadCsvExport } from '../../services/api';
import {
  ActionMenu,
  CapacityBar,
  EditorialCover,
  EmptyState,
  ErrorBanner,
  formatDateShort,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import { AssignManagerModal, type AssignTarget } from '../../components/feedback/AssignManagerModal';
import type { Brand, Enterprise, LinkingRequest, Listing, UserProfile } from '../../types/domain';

interface EnterpriseWorkspacePayload {
  enterprise: Enterprise;
  brands: Brand[];
  listings: Listing[];
  linkedRequests: LinkingRequest[];
  administrators: UserProfile[];
  activities: any[];
  documents: any[];
}

export const LinkingReviewModal: React.FC<{
  request: LinkingRequest | null;
  onClose: () => void;
  onDecided: () => void;
}> = ({ request, onClose, onDecided }) => {
  const { pushToast } = useApp();
  const [mode, setMode] = useState<'review' | 'decline' | 'approve_confirm'>('review');
  const [declineReason, setDeclineReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode('review');
    setDeclineReason('');
  }, [request?.id]);

  if (!request) return null;

  const submitDecision = async (decision: 'approve' | 'decline') => {
    setBusy(true);
    try {
      await apiRequest(`/linking-requests/${request.id}/decision`, {
        method: 'POST',
        body: { decision, reason: declineReason || undefined },
      });
      pushToast(
        'success',
        decision === 'approve' ? 'Linking request approved' : 'Linking request declined',
        decision === 'approve'
          ? `${request.listingName} is now linked to ${request.targetBrandName} with independent ownership preserved.`
          : 'Decision reason recorded in governance logs.'
      );
      onDecided();
      onClose();
    } catch (err: any) {
      pushToast('error', 'Action failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(request)}
      onClose={onClose}
      title="Review linking request"
      description={`${request.listingName} is requesting to connect with ${request.targetBrandName}.`}
      size="md"
      footer={
        mode === 'review' ? (
          <>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Close
            </button>
            {request.status === 'pending' && (
              <>
                <button
                  type="button"
                  onClick={() => setMode('decline')}
                  className="px-4 py-2 rounded-xl border border-danger/40 text-danger text-xs font-medium hover:bg-danger/10 cursor-pointer"
                >
                  Decline request
                </button>
                <button
                  type="button"
                  onClick={() => setMode('approve_confirm')}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  Approve request
                </button>
              </>
            )}
          </>
        ) : mode === 'decline' ? (
          <>
            <button
              type="button"
              onClick={() => setMode('review')}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={busy || declineReason.trim().length < 5}
              onClick={() => submitDecision('decline')}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Declining...' : 'Confirm decline'}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setMode('review')}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitDecision('approve')}
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {busy ? 'Approving...' : 'Approve linking request'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4 text-sm">
        <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-xs">
          <div className="flex justify-between gap-4">
            <span className="text-muted">Business name</span>
            <span className="font-semibold text-ink">{request.listingName}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">Independent Legal Owner</span>
            <span className="font-semibold text-ink">{request.independentOwnerName}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">Category</span>
            <span className="text-ink">{request.businessCategory}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">Contact</span>
            <span className="text-ink">{request.contactEmail} · {request.contactPhone}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted">Requested Relationship</span>
            <span className="font-medium text-ink">{request.requestedRelationship}</span>
          </div>
          <div className="flex justify-between gap-4 items-center">
            <span className="text-muted">Current Status</span>
            <StatusIndicator status={request.status} />
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-line bg-surface text-xs text-muted leading-relaxed">
          <strong className="text-ink">Ownership preservation guarantee:</strong> Approving a link connects {request.listingName} to {request.targetBrandName} for directory visibility only. Independent ownership remains exclusively with {request.independentOwnerName}.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-elevated border border-line">
            <div className="font-semibold text-ink mb-1.5">Requested Data Visibility</div>
            <ul className="space-y-1 text-muted">
              {request.requestedDataVisibility.map((v) => (
                <li key={v}>· {v}</li>
              ))}
            </ul>
          </div>
          <div className="p-3.5 rounded-xl bg-elevated border border-line">
            <div className="font-semibold text-ink mb-1.5">Permissions Requested</div>
            <ul className="space-y-1 font-mono text-[11px] text-muted">
              {request.requestedPermissions.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>

        {mode === 'decline' && (
          <div className="space-y-2 pt-2">
            <label className="block text-xs font-medium text-ink">Reason for declining request *</label>
            <textarea
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Explain why this linking request is being declined..."
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        )}

        {mode === 'approve_confirm' && (
          <div className="p-4 rounded-xl bg-accent/10 border border-accent/30 text-xs text-ink">
            Confirm creating an active linked relationship between <strong>{request.listingName}</strong> and <strong>{request.targetBrandName}</strong>. Both parties will be notified and an audit event will be recorded.
          </div>
        )}
      </div>
    </Modal>
  );
};

export const MidrocHeadOfficeFeature: React.FC<{
  enterpriseId: string;
  section: 'dashboard' | 'brands' | 'listings' | 'linked-businesses' | 'reports';
}> = ({ enterpriseId, section }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [data, setData] = useState<EnterpriseWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewReq, setReviewReq] = useState<LinkingRequest | null>(null);

  // Row detail modals
  const [detailBrand, setDetailBrand] = useState<Brand | null>(null);
  const [detailOwnedBrand, setDetailOwnedBrand] = useState<Listing | null>(null);

  // Create owned brand modal (linked businesses are strictly approve/decline only)
  const [addOwnedOpen, setAddOwnedOpen] = useState(false);
  const [targetBrandId, setTargetBrandId] = useState('');
  const [lName, setLName] = useState('');
  const [lCat, setLCat] = useState('Spas');
  const [lLoc, setLLoc] = useState('Addis Ababa, Ethiopia');
  const [lRelLoc, setLRelLoc] = useState('');
  const [lLat, setLLat] = useState<number | null>(9.0192);
  const [lLng, setLLng] = useState<number | null>(38.7618);
  const [lEmail, setLEmail] = useState('');
  const [lPhone, setLPhone] = useState('+251 11 517 0000');
  const [lDesc, setLDesc] = useState('');
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null);

  // Brand edit modal
  const [editBrand, setEditBrand] = useState<Brand | null>(null);
  const [editBrandName, setEditBrandName] = useState('');
  const [editBrandDesc, setEditBrandDesc] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<EnterpriseWorkspacePayload>(`/enterprises/${enterpriseId}`);
      setData(res);
      if (res.brands[0]) setTargetBrandId(res.brands[0].id);
    } catch (err: any) {
      setError(err.message || 'Unable to load Head Office workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [enterpriseId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Workspace unavailable.'} onRetry={load} />;

  const { enterprise, brands, listings, linkedRequests, administrators } = data;
  const pendingLinks = linkedRequests.filter((r) => r.status === 'pending');
  const approvedLinks = linkedRequests.filter((r) => r.status === 'approved');
  const pendingInvites = administrators.filter((a) => a.invitationStatus === 'pending');
  const draftBrands = brands.filter((b) => b.status === 'draft');

  const handleActivateBrand = async (b: Brand) => {
    try {
      await apiRequest(`/brands/${b.id}`, { method: 'PATCH', body: { status: 'active' } });
      pushToast('success', `${b.name} activated`, 'Brand setup marked complete.');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to activate brand', err.message);
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBrand) return;
    try {
      await apiRequest(`/brands/${editBrand.id}`, {
        method: 'PATCH',
        body: { name: editBrandName, description: editBrandDesc },
      });
      pushToast('success', `${editBrandName} updated`);
      setEditBrand(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Update failed', err.message);
    }
  };

  const handleCreateOwnedBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/brands/${targetBrandId}/listings`, {
        method: 'POST',
        body: {
          name: lName,
          category: lCat,
          description: lDesc,
          location: lLoc,
          relativeLocation: lRelLoc,
          latitude: lLat,
          longitude: lLng,
          contactEmail: lEmail || 'venue@midroc.demo.enterprise.local',
          contactPhone: lPhone,
          enabledModules: lCat === 'Spas' ? ['Treatments', 'Appointments'] : ['Events', 'Reservations'],
        },
      });
      pushToast('success', `${lName} added to Owned Brands`);
      setAddOwnedOpen(false);
      setLName('');
      setLDesc('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Operation failed', err.message);
    }
  };

  // Report chart datasets
  const brandPortfolioData = brands.map((b) => ({
    name: b.name.length > 16 ? `${b.name.slice(0, 15)}…` : b.name,
    ownedBrands: b.ownedListingsCount,
    linkedPartners: b.linkedBusinessesCount,
  }));

  const sixMonthTrendData = [
    { month: 'Jun', owned: Math.max(1, listings.length - 1), partners: Math.max(1, approvedLinks.length), activity: 28 },
    { month: 'Jul', owned: Math.max(1, listings.length - 1), partners: Math.max(1, approvedLinks.length), activity: 34 },
    { month: 'Aug', owned: listings.length, partners: Math.max(1, approvedLinks.length), activity: 41 },
    { month: 'Sep', owned: listings.length, partners: approvedLinks.length + 1, activity: 47 },
    { month: 'Oct', owned: listings.length, partners: approvedLinks.length + pendingLinks.length, activity: 53 },
    { month: 'Nov', owned: listings.length, partners: approvedLinks.length + pendingLinks.length, activity: 62 },
  ];

  return (
    <div className="space-y-8">
      {section === 'dashboard' && (
        <>
          <PageHeader
            kicker={`${enterprise.code} · Holding Group Head Office`}
            title={enterprise.headOfficeName}
            subtitle="Manage your brands, owned venues, and incoming partner linking requests."
            action={
              <div className="flex flex-wrap items-center gap-2.5">
                {brands[0] && (
                  <button
                    type="button"
                    onClick={() => {
                      const b = brands[0];
                      navigate(b.hasPublicListing ? `/brand/${b.id}/public-listing` : `/brand/${b.id}/public-listing/new`);
                    }}
                    className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-line bg-surface text-ink text-sm font-medium hover:border-accent cursor-pointer"
                  >
                    <SolarIcon name="global" active size={17} className="text-accent" />
                    Public Listing
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddOwnedOpen(true)}
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                >
                  <SolarIcon name="add-circle" active size={18} />
                  Create owned brand
                </button>
              </div>
            }
          />

          {/* 4 Focused Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => navigate(`/enterprise/${enterprise.id}/brands`)}
              className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-muted">Active primary brands</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">
                {brands.filter((b) => b.status === 'active').length}
                <span className="text-base font-normal text-muted"> / {enterprise.maxBrands}</span>
              </div>
              <div className="text-xs text-muted mt-1">{draftBrands.length} in draft setup</div>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/enterprise/${enterprise.id}/listings`)}
              className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-muted">Active owned brands</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{listings.length}</div>
              <div className="text-xs text-muted mt-1">Across primary brands</div>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/enterprise/${enterprise.id}/linked-businesses`)}
              className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-muted">Pending linking requests</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums text-warning">{pendingLinks.length}</div>
              <div className="text-xs text-muted mt-1">Approve or decline requests</div>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/enterprise/${enterprise.id}/administrators`)}
              className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-muted">Administrator invitations</div>
              <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{pendingInvites.length}</div>
              <div className="text-xs text-muted mt-1">Awaiting first-login activation</div>
            </button>
          </div>

          {/* Attention Section + Brand Overview Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="pb-3 border-b border-line">
                <h2 className="font-editorial text-2xl text-ink">Requires attention</h2>
                <p className="text-xs text-muted mt-0.5">Draft brands, partner links, and pending activations.</p>
              </div>
              <div className="divide-y divide-line">
                {!administrators.some((a) =>
                  a.assignments.some((asg) => asg.role === 'enterprise_head_office_admin')
                ) && (
                  <div className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">Head Office Admin unassigned</div>
                      <p className="text-xs text-muted mt-0.5">
                        Assign a Head Office Admin or assign admins directly to specific brands below.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAssignTarget({
                          role: 'enterprise_head_office_admin',
                          scopeType: 'enterprise',
                          scopeId: enterprise.id,
                          scopeName: enterprise.headOfficeName,
                        })
                      }
                      className="text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Assign admin
                    </button>
                  </div>
                )}
                {brands
                  .filter((b) => !b.assignedAdminId)
                  .map((b) => (
                    <div key={`unassigned-${b.id}`} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-ink">{b.name} needs Brand Admin</div>
                        <p className="text-xs text-muted mt-0.5">
                          Assign a Brand Admin with a temporary onboarding password.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAssignTarget({
                            role: 'brand_admin',
                            scopeType: 'brand',
                            scopeId: b.id,
                            scopeName: b.name,
                          })
                        }
                        className="text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Assign admin
                      </button>
                    </div>
                  ))}
                {draftBrands.map((b) => (
                  <div key={b.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{b.name} draft setup</div>
                      <p className="text-xs text-muted mt-0.5">Complete brand configuration and activate.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleActivateBrand(b)}
                      className="text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Activate brand
                    </button>
                  </div>
                ))}
                {pendingLinks.map((req) => (
                  <div key={req.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{req.listingName} linking request</div>
                      <p className="text-xs text-muted mt-0.5">
                        Requesting link to {req.targetBrandName} · Owned by {req.independentOwnerName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewReq(req)}
                      className="text-xs font-medium text-accent hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Review request
                    </button>
                  </div>
                ))}
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{inv.fullName}</div>
                      <p className="text-xs text-muted mt-0.5">Pending activation · {inv.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/enterprise/${enterprise.id}/administrators`)}
                      className="text-xs font-medium text-ink hover:text-accent whitespace-nowrap cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                ))}
                {draftBrands.length === 0 && pendingLinks.length === 0 && pendingInvites.length === 0 && (
                  <p className="py-6 text-xs text-muted text-center">All Head Office governance tasks are up to date.</p>
                )}
              </div>
            </section>

            {/* Primary Brand Cards */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-ink">Primary brands</h2>
                <CapacityBar used={brands.length} max={enterprise.maxBrands} unit="brand slots" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {brands.map((brand) => (
                  <div
                    key={brand.id}
                    className="bg-surface border border-line rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-accent/50 transition-colors"
                  >
                    <div>
                      <EditorialCover
                        src={brand.coverImage}
                        alt={brand.name}
                        fallbackTitle={brand.name}
                        fallbackIcon="layers"
                        className="h-36 mb-4"
                      />
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-editorial text-2xl text-ink">{brand.name}</h3>
                          <div className="text-xs text-muted">{brand.category}</div>
                        </div>
                        <StatusIndicator status={brand.status} />
                      </div>
                      <p className="text-xs text-muted mt-2 line-clamp-2 leading-relaxed">{brand.description}</p>
                    </div>
                    <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-muted tabular-nums">
                        {brand.ownedListingsCount} owned · {brand.linkedBusinessesCount} linked
                      </span>
                      <div className="flex items-center gap-2.5">
                        {!brand.assignedAdminId && (
                          <button
                            type="button"
                            onClick={() =>
                              setAssignTarget({
                                role: 'brand_admin',
                                scopeType: 'brand',
                                scopeId: brand.id,
                                scopeName: brand.name,
                              })
                            }
                            className="font-medium text-warning hover:underline cursor-pointer"
                          >
                            Assign Admin
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              brand.hasPublicListing
                                ? `/brand/${brand.id}/public-listing`
                                : `/brand/${brand.id}/public-listing/new`
                            )
                          }
                          className="font-medium text-ink hover:text-accent cursor-pointer"
                        >
                          {brand.hasPublicListing ? 'Public Listing' : 'Create Listing'}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/brand/${brand.id}/dashboard`)}
                          className="font-medium text-accent hover:underline cursor-pointer"
                        >
                          Open brand
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {section === 'brands' && (
        <>
          <PageHeader
            kicker={enterprise.displayName}
            title="Primary Brands"
            subtitle="Click any brand row to inspect details, complete setup, or open its workspace."
          />
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-6">Brand</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Brand Admin</th>
                    <th className="py-3.5 px-4">Portfolio</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {brands.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => setDetailBrand(b)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-6 font-semibold text-ink">{b.name}</td>
                      <td className="py-3.5 px-4 text-xs text-muted">{b.category}</td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={b.status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">
                        {b.assignedAdminName ? (
                          b.assignedAdminName
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssignTarget({
                                role: 'brand_admin',
                                scopeType: 'brand',
                                scopeId: b.id,
                                scopeName: b.name,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-warning/10 text-warning font-medium hover:bg-warning/20 cursor-pointer"
                          >
                            Assign Admin
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs tabular-nums text-ink">
                        {b.ownedListingsCount} owned · {b.linkedBusinessesCount} linked
                      </td>
                      <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          items={[
                            { label: 'Inspect details', icon: 'eye', onClick: () => setDetailBrand(b) },
                            { label: 'Open brand workspace', icon: 'layers', onClick: () => navigate(`/brand/${b.id}/dashboard`) },
                            {
                              label: b.hasPublicListing ? 'View public listing' : 'Create public listing',
                              icon: 'global',
                              onClick: () =>
                                navigate(
                                  b.hasPublicListing
                                    ? `/brand/${b.id}/public-listing`
                                    : `/brand/${b.id}/public-listing/new`
                                ),
                            },
                            {
                              label: b.assignedAdminName ? 'Reassign brand admin' : 'Assign brand admin',
                              icon: 'user-plus-rounded',
                              onClick: () =>
                                setAssignTarget({
                                  role: 'brand_admin',
                                  scopeType: 'brand',
                                  scopeId: b.id,
                                  scopeName: b.name,
                                }),
                            },
                            {
                              label: 'Edit brand details',
                              icon: 'pen-new-square',
                              onClick: () => {
                                setEditBrand(b);
                                setEditBrandName(b.name);
                                setEditBrandDesc(b.description);
                              },
                            },
                            ...(b.status === 'draft'
                              ? [{ label: 'Activate brand', icon: 'check-circle', onClick: () => handleActivateBrand(b) }]
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'listings' && (
        <>
          <PageHeader
            kicker={enterprise.displayName}
            title="Owned Brands"
            subtitle="Brand-owned properties and operational venues across MIDROC. Click any row to view details."
            action={
              <div className="flex flex-wrap items-center gap-2">
                {brands[0] && (
                  <button
                    type="button"
                    onClick={() => {
                      const b = brands[0];
                      navigate(b.hasPublicListing ? `/brand/${b.id}/public-listing` : `/brand/${b.id}/public-listing/new`);
                    }}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-line bg-surface text-ink text-xs font-medium hover:border-accent cursor-pointer"
                  >
                    <SolarIcon name="global" active size={16} className="text-accent" />
                    Public Listing
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddOwnedOpen(true)}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  <SolarIcon name="add-circle" active size={16} />
                  Create owned brand
                </button>
              </div>
            }
          />
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-6">Owned Brand</th>
                    <th className="py-3.5 px-4">Parent Brand</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Manager</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {listings.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => setDetailOwnedBrand(l)}
                      className="hover:bg-elevated/60 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-6 font-semibold text-ink">{l.name}</td>
                      <td className="py-3.5 px-4 text-xs text-ink">{l.brandName}</td>
                      <td className="py-3.5 px-4 text-xs text-muted">{l.category}</td>
                      <td className="py-3.5 px-4 text-xs text-ink">{l.managerName || 'Unassigned'}</td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={l.status} />
                      </td>
                      <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          items={[
                            { label: 'Inspect details', icon: 'eye', onClick: () => setDetailOwnedBrand(l) },
                            { label: 'Open brand workspace', icon: 'shop-2', onClick: () => navigate(`/listing/${l.id}/dashboard`) },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'linked-businesses' && (
        <>
          <PageHeader
            kicker={enterprise.displayName}
            title="Linked Business Requests"
            subtitle="Approve or decline incoming requests from independent businesses. Click any row to review or decide."
          />
          {linkedRequests.length === 0 ? (
            <EmptyState
              icon="link-round"
              title="No linking requests yet"
              description="Incoming requests from independent businesses will appear here for your approval or decline."
            />
          ) : (
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                      <th className="py-3.5 px-6">Independent Business</th>
                      <th className="py-3.5 px-4">Legal Owner</th>
                      <th className="py-3.5 px-4">Target Brand</th>
                      <th className="py-3.5 px-4">Request Date</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {linkedRequests.map((lr) => (
                      <tr
                        key={lr.id}
                        onClick={() => setReviewReq(lr)}
                        className="hover:bg-elevated/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6 font-semibold text-ink">{lr.listingName}</td>
                        <td className="py-3.5 px-4 text-xs text-ink">{lr.independentOwnerName}</td>
                        <td className="py-3.5 px-4 text-xs text-ink">{lr.targetBrandName}</td>
                        <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateShort(lr.createdAt)}</td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator status={lr.status} />
                        </td>
                        <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                          <ActionMenu
                            items={[
                              {
                                label: lr.status === 'pending' ? 'Approve or decline request' : 'View relationship details',
                                icon: 'eye',
                                onClick: () => setReviewReq(lr),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {section === 'reports' && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6"
        >
          <PageHeader
            kicker={enterprise.displayName}
            title="Head Office Reports"
            subtitle="Interactive analytics across primary brands, owned venues, partner links, and governance velocity."
            action={
              <button
                type="button"
                onClick={async () => {
                  await downloadCsvExport(`scope=listings&enterpriseId=${enterprise.id}`, `${enterprise.code}-owned-brands.csv`);
                  pushToast('success', 'MIDROC portfolio CSV exported');
                }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                <SolarIcon name="download-minimalistic" active size={16} />
                Export CSV report
              </button>
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Brand Capacity Utilization</div>
              <div className="mt-3">
                <CapacityBar used={brands.length} max={enterprise.maxBrands} unit="primary brands" />
              </div>
              <p className="text-xs text-muted mt-3">
                {Math.max(0, enterprise.maxBrands - brands.length)} brand slots available under {enterprise.subscriptionPlanName}.
              </p>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Owned Brands vs Linked Partners</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                {listings.length} owned · {approvedLinks.length} linked
              </div>
              <p className="text-xs text-muted mt-2">{pendingLinks.length} pending partner request(s) awaiting decision.</p>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Administrator Coverage</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
                {administrators.length} assigned
              </div>
              <p className="text-xs text-muted mt-2">{pendingInvites.length} awaiting temporary credential activation.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Owned Brands & Linked Partners by Brand</h2>
                <p className="text-xs text-muted mt-0.5">Portfolio distribution across each primary brand.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={brandPortfolioData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="ownedBrands" name="Owned Brands" fill="var(--accent-primary)" radius={[6, 6, 0, 0]} barSize={26} />
                    <Bar dataKey="linkedPartners" name="Linked Partners" fill="#1F7A52" radius={[6, 6, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.16 }}
              className="bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">6-Month Portfolio Activity Trend</h2>
                <p className="text-xs text-muted mt-0.5">Monthly governance actions and brand operations momentum.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sixMonthTrendData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <defs>
                      <linearGradient id="midrocActivityGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="activity"
                      name="Governance Events"
                      stroke="var(--accent-primary)"
                      strokeWidth={2.5}
                      fill="url(#midrocActivityGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </motion.section>
          </div>
        </motion.div>
      )}

      {/* Brand Detail Modal (row click) */}
      <Modal
        open={Boolean(detailBrand)}
        onClose={() => setDetailBrand(null)}
        title={detailBrand?.name || 'Brand details'}
        description={detailBrand ? `${detailBrand.category} · ${enterprise.displayName}` : undefined}
        size="md"
        footer={
          detailBrand && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditBrand(detailBrand);
                  setEditBrandName(detailBrand.name);
                  setEditBrandDesc(detailBrand.description);
                  setDetailBrand(null);
                }}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                Edit details
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = detailBrand.id;
                  setDetailBrand(null);
                  navigate(`/brand/${id}/dashboard`);
                }}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                Open brand workspace
              </button>
            </>
          )
        }
      >
        {detailBrand && (
          <div className="space-y-4 text-xs">
            <EditorialCover
              src={detailBrand.coverImage}
              alt={detailBrand.name}
              fallbackTitle={detailBrand.name}
              fallbackIcon="layers"
              className="h-40"
            />
            <p className="text-sm text-muted leading-relaxed">{detailBrand.description}</p>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <span className="text-muted block">Status</span>
                <div className="mt-1"><StatusIndicator status={detailBrand.status} /></div>
              </div>
              <div>
                <span className="text-muted block">Brand Administrator</span>
                <span className="font-semibold text-ink mt-1 block">{detailBrand.assignedAdminName || 'Unassigned'}</span>
              </div>
              <div>
                <span className="text-muted block">Owned Brands</span>
                <span className="font-semibold text-ink tabular-nums mt-1 block">{detailBrand.ownedListingsCount}</span>
              </div>
              <div>
                <span className="text-muted block">Linked Partners</span>
                <span className="font-semibold text-ink tabular-nums mt-1 block">{detailBrand.linkedBusinessesCount}</span>
              </div>
              <div>
                <span className="text-muted block">Contact Email</span>
                <span className="font-medium text-ink mt-1 block">{detailBrand.contactEmail}</span>
              </div>
              <div>
                <span className="text-muted block">Website</span>
                <span className="font-medium text-ink mt-1 block">{detailBrand.website || '—'}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Owned Brand Detail Modal (row click) */}
      <Modal
        open={Boolean(detailOwnedBrand)}
        onClose={() => setDetailOwnedBrand(null)}
        title={detailOwnedBrand?.name || 'Owned brand details'}
        description={detailOwnedBrand ? `${detailOwnedBrand.category} · Under ${detailOwnedBrand.brandName}` : undefined}
        size="md"
        footer={
          detailOwnedBrand && (
            <>
              <button
                type="button"
                onClick={() => setDetailOwnedBrand(null)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = detailOwnedBrand.id;
                  setDetailOwnedBrand(null);
                  navigate(`/listing/${id}/dashboard`);
                }}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                Open brand workspace
              </button>
            </>
          )
        }
      >
        {detailOwnedBrand && (
          <div className="space-y-4 text-xs">
            {detailOwnedBrand.coverImage && (
              <EditorialCover
                src={detailOwnedBrand.coverImage}
                alt={detailOwnedBrand.name}
                fallbackTitle={detailOwnedBrand.name}
                className="h-36"
              />
            )}
            <p className="text-sm text-muted leading-relaxed">{detailOwnedBrand.description || 'Direct brand-owned venue.'}</p>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <span className="text-muted block">Operational Status</span>
                <div className="mt-1"><StatusIndicator status={detailOwnedBrand.status} /></div>
              </div>
              <div>
                <span className="text-muted block">Assigned Manager</span>
                <span className="font-semibold text-ink mt-1 block">{detailOwnedBrand.managerName || 'Unassigned'}</span>
              </div>
              <div>
                <span className="text-muted block">Location</span>
                <span className="font-medium text-ink mt-1 block">{detailOwnedBrand.location}</span>
              </div>
              <div>
                <span className="text-muted block">Contact</span>
                <span className="font-medium text-ink mt-1 block">{detailOwnedBrand.contactEmail}</span>
              </div>
              <div className="col-span-2">
                <span className="text-muted block">Enabled Modules</span>
                <span className="font-medium text-ink mt-1 block">{detailOwnedBrand.enabledModules.join(' · ')}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Linking Review Modal */}
      <LinkingReviewModal request={reviewReq} onClose={() => setReviewReq(null)} onDecided={bumpDataVersion} />

      {/* Edit Brand Modal */}
      <Modal
        open={Boolean(editBrand)}
        onClose={() => setEditBrand(null)}
        title={`Edit ${editBrand?.name || 'brand'}`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditBrand(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-brand-form"
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Save changes
            </button>
          </>
        }
      >
        <form id="edit-brand-form" onSubmit={handleSaveBrand} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Brand name</label>
            <input
              required
              value={editBrandName}
              onChange={(e) => setEditBrandName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={3}
              value={editBrandDesc}
              onChange={(e) => setEditBrandDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Create Owned Brand Modal */}
      <Modal
        open={addOwnedOpen}
        onClose={() => setAddOwnedOpen(false)}
        title="Create owned brand"
        description="Owned brands are directly operated under your selected primary brand. Independent partner links are approved via incoming requests."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOwnedOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-owned-brand-form"
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Create owned brand
            </button>
          </>
        }
      >
        <form id="add-owned-brand-form" onSubmit={handleCreateOwnedBrand} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Primary brand *</label>
            <select
              value={targetBrandId}
              onChange={(e) => setTargetBrandId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Owned brand name *</label>
            <input
              required
              value={lName}
              onChange={(e) => setLName(e.target.value)}
              placeholder="e.g. Terrace Lounge"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Category</label>
            <select
              value={lCat}
              onChange={(e) => setLCat(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            >
              <option>Spas</option>
              <option>Clubs and Leisure</option>
              <option>Fine Dining and Restaurants</option>
              <option>Hotels and Resorts</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Contact email *</label>
            <input
              type="email"
              required
              value={lEmail}
              onChange={(e) => setLEmail(e.target.value)}
              placeholder="contact@venue.demo.enterprise.local"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Contact phone</label>
            <input
              value={lPhone}
              onChange={(e) => setLPhone(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div className="sm:col-span-2">
            <LocationPickerWithMap
              compactMap
              label="Location *"
              value={{
                address: lLoc,
                city: enterprise.city,
                country: enterprise.country,
                relativeLocation: lRelLoc,
                latitude: lLat,
                longitude: lLng,
              }}
              onChange={(loc) => {
                setLLoc(loc.address);
                setLRelLoc(loc.relativeLocation);
                setLLat(loc.latitude);
                setLLng(loc.longitude);
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={lDesc}
              onChange={(e) => setLDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      <AssignManagerModal
        target={assignTarget}
        existingAdmins={administrators}
        onClose={() => setAssignTarget(null)}
      />
    </div>
  );
};
