import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, downloadCsvExport } from '../../services/api';
import {
  ActionMenu,
  EditorialCover,
  EmptyState,
  ErrorBanner,
  formatDateShort,
  formatDateTime,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import { LinkingReviewModal } from './MidrocHeadOfficeFeature';
import type { Brand, LinkingRequest, Listing, UserProfile } from '../../types/domain';

interface LinkedPartnerEntry {
  relationshipId: string;
  relationshipType: string;
  approvedPermissions: string[];
  linkedAt: string;
  listing: Listing;
}

interface BrandPayload {
  brand: Brand;
  ownedListings: Listing[];
  linkedBusinesses: LinkedPartnerEntry[];
  linkingRequests: LinkingRequest[];
  managers: UserProfile[];
  activities: any[];
}

export const SheratonBrandFeature: React.FC<{
  brandId: string;
  section: 'dashboard' | 'profile' | 'listings' | 'linked-businesses' | 'reports';
}> = ({ brandId, section }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion, hasPerm } = useApp();
  const [data, setData] = useState<BrandPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Row detail modals
  const [detailOwnedBrand, setDetailOwnedBrand] = useState<Listing | null>(null);
  const [detailPartner, setDetailPartner] = useState<LinkedPartnerEntry | null>(null);

  // Action Modals
  const [reviewReq, setReviewReq] = useState<LinkingRequest | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<{ relationshipId: string; name: string } | null>(null);
  const [unlinkReason, setUnlinkReason] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState('Spas');
  const [newLoc, setNewLoc] = useState('Sheraton Pavilion, Addis Ababa');
  const [newRelLoc, setNewRelLoc] = useState('');
  const [newLat, setNewLat] = useState<number | null>(9.0192);
  const [newLng, setNewLng] = useState<number | null>(38.7618);
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+251 11 517 2000');
  const [newDesc, setNewDesc] = useState('');

  // Profile editor state
  const [pName, setPName] = useState('');
  const [pCat, setPCat] = useState('');
  const [pWeb, setPWeb] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<BrandPayload>(`/brands/${brandId}`);
      setData(res);
      setPName(res.brand.name);
      setPCat(res.brand.category);
      setPWeb(res.brand.website);
      setPEmail(res.brand.contactEmail);
      setPPhone(res.brand.contactPhone);
      setPDesc(res.brand.description);
    } catch (err: any) {
      setError(err.message || 'Unable to load brand workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [brandId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Brand access denied.'} onRetry={load} />;

  const { brand, ownedListings, linkedBusinesses, linkingRequests, managers } = data;
  const pendingReqs = linkingRequests.filter((r) => r.status === 'pending');

  const handleCreateOwned = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/brands/${brand.id}/listings`, {
        method: 'POST',
        body: {
          name: newName,
          category: newCat,
          description: newDesc,
          location: newLoc,
          relativeLocation: newRelLoc,
          latitude: newLat,
          longitude: newLng,
          contactEmail: newEmail,
          contactPhone: newPhone,
          enabledModules: newCat === 'Spas' ? ['Treatments', 'Appointments', 'Therapists'] : ['Events', 'Memberships', 'Reservations'],
        },
      });
      pushToast('success', `${newName} created under ${brand.name}`);
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to create owned brand', err.message);
    }
  };

  const handleToggleListingStatus = async (listing: Listing) => {
    const nextStatus = listing.status === 'suspended' ? 'active' : 'suspended';
    try {
      await apiRequest(`/listings/${listing.id}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      pushToast('success', `${listing.name} marked ${nextStatus}`);
      setDetailOwnedBrand(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Status change failed', err.message);
    }
  };

  const handleUnlink = async () => {
    if (!unlinkTarget) return;
    try {
      await apiRequest(`/relationships/${unlinkTarget.relationshipId}/unlink`, {
        method: 'POST',
        body: { reason: unlinkReason },
      });
      pushToast('info', `${unlinkTarget.name} unlinked from ${brand.name}`, 'Independent business records remain intact.');
      setUnlinkTarget(null);
      setDetailPartner(null);
      setUnlinkReason('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Unlink failed', err.message);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest(`/brands/${brand.id}`, {
        method: 'PATCH',
        body: {
          name: pName,
          category: pCat,
          website: pWeb,
          contactEmail: pEmail,
          contactPhone: pPhone,
          description: pDesc,
        },
      });
      pushToast('success', 'Brand profile saved');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Save failed', err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  // Report chart datasets
  const moduleFootprintData = [
    ...ownedListings.map((l) => ({
      name: l.name.length > 15 ? `${l.name.slice(0, 14)}…` : l.name,
      modules: l.enabledModules.length,
      ownership: 'Owned Brand',
    })),
    ...linkedBusinesses.map((lb) => ({
      name: lb.listing.name.length > 15 ? `${lb.listing.name.slice(0, 14)}…` : lb.listing.name,
      modules: lb.approvedPermissions.length,
      ownership: 'Linked Partner',
    })),
  ];

  const portfolioSplitData = [
    { name: 'Owned Brands', value: ownedListings.length, color: 'var(--accent-primary)' },
    { name: 'Linked Partners', value: linkedBusinesses.length, color: '#1F7A52' },
    { name: 'Pending Requests', value: pendingReqs.length, color: '#B4690E' },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-8">
      {section === 'dashboard' && (
        <>
          <PageHeader
            kicker={`Primary Brand · ${brand.enterpriseName}`}
            title={brand.name}
            subtitle="Manage your owned brands and review incoming partner linking requests."
            action={
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      brand.hasPublicListing
                        ? `/brand/${brand.id}/public-listing`
                        : `/brand/${brand.id}/public-listing/new`
                    )
                  }
                  className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-line bg-surface text-ink text-sm font-medium hover:border-accent cursor-pointer"
                >
                  <SolarIcon name="global" active size={17} className="text-accent" />
                  Public Listing
                </button>
                {hasPerm('listing.create') && (
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    <SolarIcon name="add-circle" active size={18} />
                    Create owned brand
                  </button>
                )}
              </div>
            }
          />

          {/* Editorial Brand Hero Banner + Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7">
              <EditorialCover
                src={brand.coverImage}
                alt={brand.name}
                fallbackTitle={brand.name}
                className="h-60 lg:h-full min-h-[220px]"
              />
            </div>
            <div className="lg:col-span-5 grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => navigate(`/brand/${brand.id}/listings`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Active owned brands</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{ownedListings.length}</div>
                <div className="text-xs text-muted mt-1">Direct brand ownership</div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/brand/${brand.id}/linked-businesses`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Linked businesses</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{linkedBusinesses.length}</div>
                <div className="text-xs text-muted mt-1">Independent partners</div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/brand/${brand.id}/linked-businesses`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Pending link requests</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-warning">{pendingReqs.length}</div>
                <div className="text-xs text-muted mt-1">Approve or decline</div>
              </button>
              <button
                type="button"
                onClick={() => navigate(`/brand/${brand.id}/administrators`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Venue managers</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{managers.length}</div>
                <div className="text-xs text-muted mt-1">Scoped to {brand.name}</div>
              </button>
            </div>
          </div>

          {/* Visually Separated Owned vs Linked Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Owned brands</h2>
                  <p className="text-xs text-muted mt-0.5">Venues directly owned and governed by {brand.name}.</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/brand/${brand.id}/listings`)}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  Manage all
                </button>
              </div>
              <div className="space-y-4">
                {ownedListings.map((l) => (
                  <div
                    key={l.id}
                    onClick={() => setDetailOwnedBrand(l)}
                    className="p-4 rounded-xl bg-elevated border border-line hover:border-accent/50 transition-colors flex items-start gap-4 cursor-pointer"
                  >
                    {l.coverImage && (
                      <img
                        src={l.coverImage}
                        alt={l.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-lg object-cover shrink-0 border border-line"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink truncate">{l.name}</span>
                        <StatusIndicator status={l.status} />
                      </div>
                      <div className="text-xs text-muted mt-0.5 truncate">
                        {l.category} · Manager: {l.managerName || 'Unassigned'}
                      </div>
                      <div className="text-[11px] text-muted mt-2 truncate">{l.enabledModules.join(' · ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Linked businesses</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Independently owned partners approved via request.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/brand/${brand.id}/linked-businesses`)}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  View requests ({pendingReqs.length})
                </button>
              </div>
              <div className="space-y-4">
                {linkedBusinesses.map((lb) => (
                  <div
                    key={lb.relationshipId}
                    onClick={() => setDetailPartner(lb)}
                    className="p-4 rounded-xl bg-elevated border border-line hover:border-accent/50 transition-colors space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{lb.listing.name}</span>
                      <StatusIndicator status="approved" label="Linked Partner" />
                    </div>
                    <div className="text-xs text-muted">
                      Independent owner: <span className="text-ink font-medium">{lb.listing.independentOwnerName}</span>
                    </div>
                    <div className="text-xs text-muted">
                      {lb.relationshipType} · Linked {formatDateShort(lb.linkedAt)}
                    </div>
                  </div>
                ))}
                {pendingReqs.map((req) => (
                  <div key={req.id} className="p-4 rounded-xl border border-dashed border-warning/50 bg-warning/[0.04] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{req.listingName}</div>
                      <div className="text-xs text-muted">Pending link request · {req.independentOwnerName}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewReq(req)}
                      className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                    >
                      Review
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {section === 'profile' && (
        <>
          <PageHeader
            kicker={brand.enterpriseName}
            title={`${brand.name} Brand Profile`}
            subtitle="Maintain brand description, industry classification, and public contact information."
          />
          <form onSubmit={handleSaveProfile} className="max-w-2xl bg-surface border border-line rounded-2xl p-6 space-y-4">
            <EditorialCover src={brand.coverImage} alt={brand.name} fallbackTitle={brand.name} className="h-48" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Brand name</label>
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Category</label>
                <input
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Website</label>
                <input
                  value={pWeb}
                  onChange={(e) => setPWeb(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact email</label>
                <input
                  type="email"
                  value={pEmail}
                  onChange={(e) => setPEmail(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact phone</label>
                <input
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Brand narrative</label>
              <textarea
                rows={3}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="h-10 px-5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </>
      )}

      {section === 'listings' && (
        <>
          <PageHeader
            kicker={brand.name}
            title="Owned Brands"
            subtitle={`Operational venues owned directly by ${brand.name}. Click any row to view details.`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      brand.hasPublicListing
                        ? `/brand/${brand.id}/public-listing`
                        : `/brand/${brand.id}/public-listing/new`
                    )
                  }
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-line bg-surface text-ink text-xs font-medium hover:border-accent cursor-pointer"
                >
                  <SolarIcon name="global" active size={16} className="text-accent" />
                  Public Listing
                </button>
                {hasPerm('listing.create') && (
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    <SolarIcon name="add-circle" active size={16} />
                    Create owned brand
                  </button>
                )}
              </div>
            }
          />
          {ownedListings.length === 0 ? (
            <EmptyState
              icon="shop-2"
              title="No owned brands"
              description={`Create your first owned brand under ${brand.name}.`}
            />
          ) : (
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                      <th className="py-3.5 px-6">Owned Brand</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Manager</th>
                      <th className="py-3.5 px-4">Enabled Modules</th>
                      <th className="py-3.5 px-4">Updated</th>
                      <th className="py-3.5 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {ownedListings.map((l) => (
                      <tr
                        key={l.id}
                        onClick={() => setDetailOwnedBrand(l)}
                        className="hover:bg-elevated/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6 font-semibold text-ink">{l.name}</td>
                        <td className="py-3.5 px-4 text-xs text-muted">{l.category}</td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator status={l.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink">{l.managerName || 'Unassigned'}</td>
                        <td className="py-3.5 px-4 text-xs text-muted">{l.enabledModules.join(' · ')}</td>
                        <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateShort(l.updatedAt)}</td>
                        <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                          <ActionMenu
                            items={[
                              { label: 'Inspect details', icon: 'eye', onClick: () => setDetailOwnedBrand(l) },
                              {
                                label: 'Open venue workspace',
                                icon: 'shop-2',
                                onClick: () => navigate(`/listing/${l.id}/dashboard`),
                              },
                              {
                                label: l.status === 'suspended' ? 'Restore owned brand' : 'Suspend owned brand',
                                icon: 'forbidden-circle',
                                destructive: l.status !== 'suspended',
                                dividerBefore: true,
                                onClick: () => handleToggleListingStatus(l),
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

      {section === 'linked-businesses' && (
        <>
          <PageHeader
            kicker={brand.name}
            title="Linked Businesses & Requests"
            subtitle="Approve or decline incoming independent partner requests. Click any row to inspect details or make a decision."
          />

          <div className="space-y-6">
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-line">
                <h2 className="font-editorial text-2xl text-ink">Active linked partnerships</h2>
              </div>
              {linkedBusinesses.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted">No active linked businesses.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                        <th className="py-3 px-6">Business</th>
                        <th className="py-3 px-4">Independent Owner</th>
                        <th className="py-3 px-4">Relationship</th>
                        <th className="py-3 px-4">Approved Permissions</th>
                        <th className="py-3 px-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-sm">
                      {linkedBusinesses.map((lb) => (
                        <tr
                          key={lb.relationshipId}
                          onClick={() => setDetailPartner(lb)}
                          className="hover:bg-elevated/60 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-6 font-semibold text-ink">{lb.listing.name}</td>
                          <td className="py-3.5 px-4 text-xs font-medium text-ink">
                            {lb.listing.independentOwnerName}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-muted">{lb.relationshipType}</td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-muted">
                            {lb.approvedPermissions.join(', ')}
                          </td>
                          <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                            <ActionMenu
                              items={[
                                { label: 'View partner details', icon: 'eye', onClick: () => setDetailPartner(lb) },
                                {
                                  label: 'Unlink partner business',
                                  icon: 'link-broken',
                                  destructive: true,
                                  dividerBefore: true,
                                  onClick: () =>
                                    setUnlinkTarget({
                                      relationshipId: lb.relationshipId,
                                      name: lb.listing.name,
                                    }),
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-line">
                <h2 className="font-editorial text-2xl text-ink">Incoming linking requests</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                      <th className="py-3 px-6">Business</th>
                      <th className="py-3 px-4">Independent Owner</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {linkingRequests.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => setReviewReq(r)}
                        className="hover:bg-elevated/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6 font-medium text-ink">{r.listingName}</td>
                        <td className="py-3.5 px-4 text-xs text-muted">{r.independentOwnerName}</td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator status={r.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateTime(r.createdAt)}</td>
                        <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                          <ActionMenu
                            items={[
                              {
                                label: r.status === 'pending' ? 'Approve or decline request' : 'View details',
                                icon: 'eye',
                                onClick: () => setReviewReq(r),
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
          </div>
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
            kicker={brand.name}
            title="Brand Reports"
            subtitle="Visual analytics covering owned brands, partner permissions, and operational modules."
            action={
              <button
                type="button"
                onClick={async () => {
                  await downloadCsvExport(`scope=listings&brandId=${brand.id}`, `${brand.name.toLowerCase()}-owned-brands.csv`);
                  pushToast('success', `${brand.name} CSV report downloaded`);
                }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                <SolarIcon name="download-minimalistic" active size={16} />
                Export CSV
              </button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Owned Brands</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-2">{ownedListings.length}</div>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Active Linked Partners</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-2">{linkedBusinesses.length}</div>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Assigned Venue Managers</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-2">{managers.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="lg:col-span-7 bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Active Modules & Permissions by Venue</h2>
                <p className="text-xs text-muted mt-0.5">Configured operational capabilities across owned and linked venues.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={moduleFootprintData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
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
                    <Bar dataKey="modules" name="Enabled Modules / Scopes" fill="var(--accent-primary)" radius={[6, 6, 0, 0]} barSize={32} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.16 }}
              className="lg:col-span-5 bg-surface border border-line rounded-2xl p-6"
            >
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Portfolio Composition</h2>
                <p className="text-xs text-muted mt-0.5">Owned brands vs approved partners and pending reviews.</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={portfolioSplitData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="48%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={4}
                    >
                      {portfolioSplitData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </motion.section>
          </div>
        </motion.div>
      )}

      {/* Owned Brand Detail Modal */}
      <Modal
        open={Boolean(detailOwnedBrand)}
        onClose={() => setDetailOwnedBrand(null)}
        title={detailOwnedBrand?.name || 'Owned brand details'}
        description={detailOwnedBrand ? `${detailOwnedBrand.category} · Directly owned by ${brand.name}` : undefined}
        size="md"
        footer={
          detailOwnedBrand && (
            <>
              <button
                type="button"
                onClick={() => handleToggleListingStatus(detailOwnedBrand)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                {detailOwnedBrand.status === 'suspended' ? 'Restore owned brand' : 'Suspend'}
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
                Open venue workspace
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
            <p className="text-sm text-muted leading-relaxed">{detailOwnedBrand.description || 'Brand-owned operational venue.'}</p>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-elevated border border-line">
              <div>
                <span className="text-muted block">Status</span>
                <div className="mt-1"><StatusIndicator status={detailOwnedBrand.status} /></div>
              </div>
              <div>
                <span className="text-muted block">Manager</span>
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

      {/* Active Linked Partner Detail Modal */}
      <Modal
        open={Boolean(detailPartner)}
        onClose={() => setDetailPartner(null)}
        title={detailPartner?.listing.name || 'Linked partner'}
        description={detailPartner ? `Independent Partner · ${detailPartner.relationshipType}` : undefined}
        size="md"
        footer={
          detailPartner && (
            <>
              <button
                type="button"
                onClick={() => setDetailPartner(null)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() =>
                  setUnlinkTarget({
                    relationshipId: detailPartner.relationshipId,
                    name: detailPartner.listing.name,
                  })
                }
                className="px-4 py-2 rounded-xl border border-danger/40 text-danger text-xs font-medium hover:bg-danger/10 cursor-pointer"
              >
                Unlink partner
              </button>
            </>
          )
        }
      >
        {detailPartner && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5">
              <div className="flex justify-between gap-4">
                <span className="text-muted">Independent Legal Owner</span>
                <span className="font-semibold text-ink">{detailPartner.listing.independentOwnerName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">Category</span>
                <span className="text-ink">{detailPartner.listing.category}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">Linked Since</span>
                <span className="text-ink tabular-nums">{formatDateShort(detailPartner.linkedAt)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted">Contact</span>
                <span className="text-ink">{detailPartner.listing.contactEmail}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-surface border border-line">
              <div className="font-semibold text-ink mb-1.5">Approved Visibility Scopes</div>
              <ul className="space-y-1 font-mono text-[11px] text-muted">
                {detailPartner.approvedPermissions.map((p) => (
                  <li key={p}>· {p}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Owned Brand Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Create owned brand under ${brand.name}`}
        description="Creates a directly owned venue. Independent businesses are connected strictly by approving incoming linking requests."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="sheraton-add-listing"
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Create owned brand
            </button>
          </>
        }
      >
        <form id="sheraton-add-listing" onSubmit={handleCreateOwned} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Owned brand name *</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Executive Wellness Lounge"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Business category</label>
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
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
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="venue@sheraton.demo.enterprise.local"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div className="sm:col-span-2">
            <LocationPickerWithMap
              compactMap
              label="Location *"
              value={{
                address: newLoc,
                city: 'Addis Ababa',
                country: 'Ethiopia',
                relativeLocation: newRelLoc,
                latitude: newLat,
                longitude: newLng,
              }}
              onChange={(loc) => {
                setNewLoc(loc.address);
                setNewRelLoc(loc.relativeLocation);
                setNewLat(loc.latitude);
                setNewLng(loc.longitude);
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Unlink Confirmation Modal */}
      <Modal
        open={Boolean(unlinkTarget)}
        onClose={() => setUnlinkTarget(null)}
        title={`Unlink ${unlinkTarget?.name || 'business'}`}
        description={`Removing this link disconnects ${unlinkTarget?.name} from ${brand.name}'s directory and revokes shared concierge referral permissions. ${unlinkTarget?.name} continues operating independently.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUnlinkTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={unlinkReason.trim().length < 5}
              onClick={handleUnlink}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              Confirm unlink
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-medium text-ink">Reason for unlinking *</label>
          <textarea
            rows={3}
            value={unlinkReason}
            onChange={(e) => setUnlinkReason(e.target.value)}
            placeholder="Document reason for ending the linked partnership..."
            className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
          />
        </div>
      </Modal>

      <LinkingReviewModal request={reviewReq} onClose={() => setReviewReq(null)} onDecided={bumpDataVersion} />
    </div>
  );
};
