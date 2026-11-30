import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, ApiError } from '../../services/api';
import {
  EditorialCover,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
  formatDateTime,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import type {
  Brand,
  BrandDesign,
  BrandDesignChangeRequest,
  BrandPublicListing,
  DesignBlock,
  DesignBlockType,
  Enterprise,
} from '../../types/domain';

interface BrandDesignContextPayload {
  brand: {
    id: string;
    name: string;
    category: string;
    description: string;
    website: string;
    contactEmail: string;
    contactPhone: string;
    coverImage: string | null;
    enterpriseId: string;
    enterpriseName: string;
    enterpriseLogo: string | null;
    enterpriseAddress: string;
    enterpriseCity: string;
    enterpriseCountry: string;
    enterpriseRelativeLocation: string;
    enterpriseSocialLinks: Record<string, string>;
  };
  publicListing: BrandPublicListing | null;
  ownedListings: Array<{ id: string; name: string; category: string; location: string; description: string; coverImage: string | null }>;
  linkedBusinesses: Array<{
    id: string;
    name: string;
    category: string;
    description: string;
    location: string;
    contactEmail: string;
    contactPhone: string;
    coverImage: string | null;
    independentOwnerName: string;
    relationshipType: string;
  }>;
  branches: Array<{ id: string; name: string; city: string; address: string; isHeadquarters: boolean; enabledServices: string[] }>;
  designs: BrandDesign[];
  changeRequests: BrandDesignChangeRequest[];
}

const SECTION_CATALOG: Array<{ type: DesignBlockType; label: string; icon: string; desc: string }> = [
  { type: 'hero', label: 'Hero Showcase', icon: 'star-circle', desc: 'Brand cover, headline & tagline' },
  { type: 'about', label: 'About & Story', icon: 'document-text', desc: 'Brand narrative & overview' },
  { type: 'featured_services', label: 'Featured Services', icon: 'medal-star', desc: 'Signature service cards' },
  { type: 'linked_businesses', label: 'Linked Businesses', icon: 'link-round', desc: 'Approved partner venues' },
  { type: 'owned_venues', label: 'Owned Venues / Branches', icon: 'city', desc: 'Brand locations & properties' },
  { type: 'hours', label: 'Opening Hours', icon: 'clock-circle', desc: 'Weekly operating schedule' },
  { type: 'location', label: 'Location & Directions', icon: 'map-point', desc: 'Address & relative landmarks' },
  { type: 'amenities', label: 'Amenities & Perks', icon: 'check-circle', desc: 'Customer facilities checklist' },
  { type: 'gallery', label: 'Media Gallery', icon: 'gallery', desc: 'Photos from public listing' },
  { type: 'contact_social', label: 'Contact & Social', icon: 'global', desc: 'Email, phone & social links' },
];

const TEMPLATES = [
  {
    id: 'tpl-editorial-luxury',
    name: 'Editorial Luxury Showcase',
    layoutStyle: 'editorial' as const,
    accentColor: '#D65D38',
    desc: 'Warm magazine hero, brand story, featured services, linked partners, hours, and directions.',
    blockTypes: ['hero', 'about', 'featured_services', 'linked_businesses', 'hours', 'location', 'contact_social'] as DesignBlockType[],
  },
  {
    id: 'tpl-hospitality-hub',
    name: 'Modern Hospitality Hub',
    layoutStyle: 'modern' as const,
    accentColor: '#1F7A54',
    desc: 'Experience-first layout highlighting venues/branches, amenities, gallery, and partner dining.',
    blockTypes: ['hero', 'amenities', 'owned_venues', 'linked_businesses', 'gallery', 'hours', 'location'] as DesignBlockType[],
  },
  {
    id: 'tpl-executive-directory',
    name: 'Executive Directory & Services',
    layoutStyle: 'executive' as const,
    accentColor: '#2B5EA7',
    desc: 'Structured corporate layout with overview, locations, partner network, and contact channels.',
    blockTypes: ['hero', 'about', 'owned_venues', 'featured_services', 'linked_businesses', 'location', 'contact_social'] as DesignBlockType[],
  },
];

function buildBlocksFromTemplate(
  tpl: (typeof TEMPLATES)[number],
  ctx: BrandDesignContextPayload
): DesignBlock[] {
  const b = ctx.brand;
  const pub = ctx.publicListing;
  const allLinkedIds = ctx.linkedBusinesses.map((lb) => lb.id);

  return tpl.blockTypes.map((type, idx) => {
    const id = `blk-${type}-${Date.now()}-${idx}`;
    switch (type) {
      case 'hero':
        return {
          id,
          type,
          title: pub?.title || b.name,
          subtitle: pub?.tagline || `${b.category} · ${b.enterpriseName}`,
          variant: 'editorial',
          visible: true,
        };
      case 'about':
        return {
          id,
          type,
          title: `About ${b.name}`,
          content: pub?.description || b.description || `${b.name} operates under ${b.enterpriseName}.`,
          variant: 'split',
          visible: true,
        };
      case 'featured_services':
        return {
          id,
          type,
          title: 'Featured Services & Offerings',
          subtitle: `${pub?.featuredServices.length || 0} highlighted services`,
          variant: 'card',
          visible: true,
        };
      case 'linked_businesses':
        return {
          id,
          type,
          title: 'Linked Partner Businesses',
          subtitle: 'Verified independent partners connected with our brand.',
          variant: 'card',
          visible: true,
          selectedLinkedIds: allLinkedIds,
        };
      case 'owned_venues':
        return {
          id,
          type,
          title: ctx.branches.length > 0 ? 'Locations & Branches' : 'Owned Venues',
          subtitle: `${ctx.branches.length || ctx.ownedListings.length} active destinations`,
          variant: 'card',
          visible: true,
        };
      case 'hours':
        return {
          id,
          type,
          title: 'Opening & Closing Hours',
          variant: 'minimal',
          visible: true,
        };
      case 'location':
        return {
          id,
          type,
          title: 'Location & Landmark Directions',
          content: pub?.location || `${b.enterpriseAddress}, ${b.enterpriseCity}`,
          subtitle: pub?.relativeLocation || b.enterpriseRelativeLocation,
          variant: 'split',
          visible: true,
        };
      case 'amenities':
        return {
          id,
          type,
          title: 'Amenities & Guest Facilities',
          variant: 'card',
          visible: true,
        };
      case 'gallery':
        return {
          id,
          type,
          title: 'Gallery & Visual Showcase',
          variant: 'editorial',
          visible: true,
        };
      case 'contact_social':
      default:
        return {
          id,
          type: 'contact_social',
          title: 'Connect With Us',
          subtitle: pub?.contactEmail || b.contactEmail,
          variant: 'minimal',
          visible: true,
        };
    }
  });
}

// ============================================================
// REUSABLE CUSTOMER-FACING DESIGN RENDERER (LIVE PREVIEW / VIEW)
// ============================================================

/** Shared live renderer for customer-facing brand design blocks (supports interactive builder drag-and-drop or read-only preview). */
export const BrandDesignPreviewCanvas: React.FC<{
  design: Pick<BrandDesign, 'title' | 'version' | 'status' | 'blocks' | 'themeConfig' | 'linkedListingIds'>;
  ctx: BrandDesignContextPayload;
  interactive?: boolean;
  selectedBlockId?: string | null;
  onSelectBlock?: (id: string) => void;
  onMoveBlock?: (fromIdx: number, toIdx: number) => void;
  onRemoveBlock?: (id: string) => void;
  onToggleBlock?: (id: string) => void;
  onDropCatalogType?: (type: DesignBlockType, insertIdx: number) => void;
}> = ({
  design,
  ctx,
  interactive = false,
  selectedBlockId,
  onSelectBlock,
  onMoveBlock,
  onRemoveBlock,
  onToggleBlock,
  onDropCatalogType,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const { brand, publicListing, ownedListings, linkedBusinesses, branches } = ctx;
  const accent = design.themeConfig?.accentColor || '#D65D38';
  const blocksToRender = interactive ? design.blocks : design.blocks.filter((b) => b.visible);

  return (
    <div className="space-y-4">
      {blocksToRender.map((blk, idx) => {
        const isSelected = interactive && selectedBlockId === blk.id;
        const linkedToShow = blk.selectedLinkedIds?.length
          ? linkedBusinesses.filter((lb) => blk.selectedLinkedIds!.includes(lb.id))
          : linkedBusinesses;

        return (
          <div
            key={blk.id}
            draggable={interactive}
            onDragStart={(e) => {
              if (!interactive) return;
              setDragIdx(idx);
              e.dataTransfer.setData('text/plain', String(idx));
            }}
            onDragOver={(e) => {
              if (interactive) e.preventDefault();
            }}
            onDrop={(e) => {
              if (!interactive) return;
              e.preventDefault();
              const catalogType = e.dataTransfer.getData('application/x-meridian-block') as DesignBlockType;
              if (catalogType && onDropCatalogType) {
                onDropCatalogType(catalogType, idx);
                setDragIdx(null);
                return;
              }
              if (dragIdx !== null && dragIdx !== idx && onMoveBlock) {
                onMoveBlock(dragIdx, idx);
              }
              setDragIdx(null);
            }}
            onClick={() => interactive && onSelectBlock?.(blk.id)}
            className={`rounded-2xl border transition-all overflow-hidden ${
              !blk.visible ? 'opacity-50 border-dashed border-line bg-elevated/40' : 'bg-surface border-line'
            } ${isSelected ? 'ring-2 ring-accent border-accent' : interactive ? 'hover:border-accent/50 cursor-pointer' : ''}`}
          >
            {interactive && (
              <div className="px-4 py-2 bg-elevated border-b border-line flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <SolarIcon name="hamburger-menu" size={14} className="text-muted cursor-grab" />
                  <span className="uppercase tracking-wider text-muted">{blk.type.replace('_', ' ')}</span>
                  <span className="text-ink">· {blk.title}</span>
                </div>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveBlock?.(idx, idx - 1)}
                    className="px-1.5 py-0.5 rounded border border-line bg-surface text-ink disabled:opacity-40 cursor-pointer"
                    title="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === design.blocks.length - 1}
                    onClick={() => onMoveBlock?.(idx, idx + 1)}
                    className="px-1.5 py-0.5 rounded border border-line bg-surface text-ink disabled:opacity-40 cursor-pointer"
                    title="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBlock?.(blk.id)}
                    className="px-2 py-0.5 rounded border border-line bg-surface text-muted hover:text-ink cursor-pointer"
                  >
                    {blk.visible ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveBlock?.(blk.id)}
                    className="px-2 py-0.5 rounded border border-danger/30 text-danger hover:bg-danger/10 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}

            <div className="p-5 sm:p-6">
              {blk.type === 'hero' && (
                <div className="space-y-4">
                  <EditorialCover
                    src={publicListing?.coverImage || brand.coverImage}
                    alt={blk.title}
                    fallbackTitle={blk.title}
                    className="h-52 rounded-xl"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span
                        className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold text-white mb-2"
                        style={{ backgroundColor: accent }}
                      >
                        {brand.category}
                      </span>
                      <h2 className="font-editorial text-3xl sm:text-4xl text-ink">{blk.title}</h2>
                      {blk.subtitle && <p className="text-sm text-muted mt-1">{blk.subtitle}</p>}
                    </div>
                  </div>
                </div>
              )}

              {blk.type === 'about' && (
                <div className="space-y-2">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <p className="text-sm text-muted leading-relaxed">
                    {blk.content || publicListing?.description || brand.description}
                  </p>
                </div>
              )}

              {blk.type === 'featured_services' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                    {blk.subtitle && <p className="text-xs text-muted">{blk.subtitle}</p>}
                  </div>
                  {publicListing?.featuredServices?.length ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {publicListing.featuredServices.map((fs) => (
                        <div key={fs.id} className="p-4 rounded-xl bg-elevated border border-line space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold" style={{ color: accent }}>
                              {fs.badge || 'Featured'}
                            </span>
                            <span className="font-semibold text-ink">{fs.priceLabel}</span>
                          </div>
                          <div className="text-sm font-semibold text-ink">{fs.title}</div>
                          <p className="text-xs text-muted">{fs.description}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">
                      Services configured in Public Listing will appear here automatically.
                    </p>
                  )}
                </div>
              )}

              {blk.type === 'linked_businesses' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                    {blk.subtitle && <p className="text-xs text-muted">{blk.subtitle}</p>}
                  </div>
                  {linkedToShow.length === 0 ? (
                    <p className="text-xs text-muted">No approved linked partner businesses selected.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {linkedToShow.map((lb) => (
                        <div key={lb.id} className="p-4 rounded-xl bg-elevated border border-line flex items-start gap-3">
                          {lb.coverImage && (
                            <img
                              src={lb.coverImage}
                              alt={lb.name}
                              className="w-14 h-14 rounded-lg object-cover border border-line shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-ink truncate">{lb.name}</div>
                            <div className="text-[11px] font-medium" style={{ color: accent }}>
                              {lb.relationshipType} · {lb.category}
                            </div>
                            <div className="text-[11px] text-muted mt-0.5 truncate">
                              {lb.location} · Owned by {lb.independentOwnerName}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {blk.type === 'owned_venues' && (
                <div className="space-y-3">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {branches.map((br) => (
                      <div key={br.id} className="p-3.5 rounded-xl bg-elevated border border-line text-xs">
                        <div className="font-semibold text-ink">
                          {br.name} {br.isHeadquarters ? '· HQ' : ''}
                        </div>
                        <div className="text-muted mt-0.5">
                          {br.address}, {br.city}
                        </div>
                      </div>
                    ))}
                    {ownedListings.map((ol) => (
                      <div key={ol.id} className="p-3.5 rounded-xl bg-elevated border border-line text-xs">
                        <div className="font-semibold text-ink">{ol.name}</div>
                        <div className="text-muted mt-0.5">
                          {ol.category} · {ol.location}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {blk.type === 'hours' && (
                <div className="space-y-3">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  {publicListing?.openingHours?.length ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {publicListing.openingHours.map((h) => (
                        <div key={h.day} className="flex justify-between p-2.5 rounded-lg bg-elevated border border-line">
                          <span className="font-medium text-ink">{h.day}</span>
                          <span className="font-mono text-muted">
                            {h.isOpen ? `${h.openTime} – ${h.closeTime}` : 'Closed'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">Standard business hours: Mon – Sun 08:00 – 22:00</p>
                  )}
                </div>
              )}

              {blk.type === 'location' && (
                <div className="space-y-2 text-xs">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <p className="text-sm font-medium text-ink">
                    {blk.content || publicListing?.location || `${brand.enterpriseAddress}, ${brand.enterpriseCity}`}
                  </p>
                  {(blk.subtitle || publicListing?.relativeLocation || brand.enterpriseRelativeLocation) && (
                    <p className="text-muted">
                      Relative Location: {blk.subtitle || publicListing?.relativeLocation || brand.enterpriseRelativeLocation}
                    </p>
                  )}
                </div>
              )}

              {blk.type === 'amenities' && (
                <div className="space-y-3">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <div className="flex flex-wrap gap-2">
                    {(publicListing?.amenities || ['Concierge Service', 'Verified Enterprise Partner', 'Direct Support']).map(
                      (am) => (
                        <span
                          key={am}
                          className="px-3 py-1 rounded-xl bg-elevated border border-line text-xs font-medium text-ink"
                        >
                          ✓ {am}
                        </span>
                      )
                    )}
                  </div>
                </div>
              )}

              {blk.type === 'gallery' && (
                <div className="space-y-3">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <div className="grid grid-cols-3 gap-3">
                    {(publicListing?.galleryImages?.length
                      ? publicListing.galleryImages
                      : brand.coverImage
                      ? [brand.coverImage]
                      : []
                    ).map((img, i) => (
                      <img key={i} src={img} alt="Gallery" className="h-28 w-full object-cover rounded-xl border border-line" />
                    ))}
                  </div>
                </div>
              )}

              {blk.type === 'contact_social' && (
                <div className="space-y-2 text-xs">
                  <h3 className="font-editorial text-2xl text-ink">{blk.title}</h3>
                  <div className="flex flex-wrap gap-4 text-ink">
                    <span>Email: {publicListing?.contactEmail || brand.contactEmail}</span>
                    <span>Phone: {publicListing?.contactPhone || brand.contactPhone}</span>
                    {(publicListing?.website || brand.website) && (
                      <span>Web: {publicListing?.website || brand.website}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ============================================================
// 1. HEAD OFFICE DRAG-AND-DROP BRAND DESIGN BUILDER
// ============================================================

/**
 * Head Office drag-and-drop brand design builder. Automatically hydrates templates with brand
 * and linked business data, tracks Super Admin review feedback, and forks v2 drafts when an
 * already-approved design is modified.
 */
export const HeadOfficeDesignStudioPage: React.FC<{ enterpriseId: string }> = ({ enterpriseId }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [brands, setBrands] = useState<Brand[]>([]);
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [selectedBrandId, setSelectedBrandId] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('brandId') || '';
  });
  const [ctx, setCtx] = useState<BrandDesignContextPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Builder state
  const [stepMode, setStepMode] = useState<'select_template' | 'builder' | 'view'>('builder');
  const [editingDesignId, setEditingDesignId] = useState<string | null>(null);
  const [editingDesignStatus, setEditingDesignStatus] = useState<BrandDesign['status']>('draft');
  const [editingDesignVersion, setEditingDesignVersion] = useState<number>(1);
  const [declineReason, setDeclineReason] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [templateName, setTemplateName] = useState(TEMPLATES[0].name);
  const [designTitle, setDesignTitle] = useState('');
  const [blocks, setBlocks] = useState<DesignBlock[]>([]);
  const [themeConfig, setThemeConfig] = useState<BrandDesign['themeConfig']>({
    accentColor: '#D65D38',
    layoutStyle: 'editorial',
    showLinkedBusinesses: true,
  });
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadEnterprise = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ enterprise: Enterprise; brands: Brand[] }>(`/enterprises/${enterpriseId}`);
      setEnterprise(res.enterprise);
      setBrands(res.brands);
      if (!selectedBrandId && res.brands[0]) {
        setSelectedBrandId(res.brands[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Head Office brands.');
    } finally {
      setLoading(false);
    }
  }, [enterpriseId, selectedBrandId]);

  useEffect(() => {
    loadEnterprise();
  }, [loadEnterprise, dataVersion]);

  const loadBrandContext = useCallback(async (bId: string) => {
    if (!bId) return;
    try {
      const res = await apiRequest<BrandDesignContextPayload>(`/brands/${bId}/designs`);
      setCtx(res);
      if (res.designs.length > 0) {
        const latest = res.designs[0];
        setEditingDesignId(latest.id);
        setEditingDesignStatus(latest.status);
        setEditingDesignVersion(latest.version);
        setDeclineReason(latest.status === 'declined' ? latest.decisionReason : null);
        setTemplateId(latest.templateId);
        setTemplateName(latest.templateName);
        setDesignTitle(latest.title);
        setBlocks(latest.blocks);
        setThemeConfig(latest.themeConfig || { accentColor: '#D65D38', layoutStyle: 'editorial' });
        setSelectedBlockId(latest.blocks[0]?.id || null);
        setStepMode('builder');
      } else {
        setEditingDesignId(null);
        setEditingDesignStatus('draft');
        setEditingDesignVersion(1);
        setDeclineReason(null);
        setDesignTitle(`${res.brand.name} Customer Experience`);
        setBlocks(buildBlocksFromTemplate(TEMPLATES[0], res));
        setStepMode('select_template');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load brand design studio.');
    }
  }, []);

  useEffect(() => {
    if (selectedBrandId) {
      loadBrandContext(selectedBrandId);
    }
  }, [selectedBrandId, dataVersion, loadBrandContext]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !enterprise) return <ErrorBanner message={error || 'Workspace unavailable.'} onRetry={loadEnterprise} />;

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) || null;
  const openChangeRequests = (ctx?.changeRequests || []).filter((c) => c.status === 'open');

  const handleApplyTemplate = (tpl: (typeof TEMPLATES)[number]) => {
    if (!ctx) return;
    setTemplateId(tpl.id);
    setTemplateName(tpl.name);
    setThemeConfig({ accentColor: tpl.accentColor, layoutStyle: tpl.layoutStyle, showLinkedBusinesses: true });
    const built = buildBlocksFromTemplate(tpl, ctx);
    setBlocks(built);
    setSelectedBlockId(built[0]?.id || null);
    if (!designTitle.trim()) setDesignTitle(`${ctx.brand.name} Customer Experience`);
    setStepMode('builder');
  };

  const handleMoveBlock = (fromIdx: number, toIdx: number) => {
    setBlocks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleAddBlock = (type: DesignBlockType, insertIdx?: number) => {
    if (!ctx) return;
    const cat = SECTION_CATALOG.find((c) => c.type === type)!;
    const newBlk: DesignBlock = {
      id: `blk-${type}-${Date.now()}`,
      type,
      title: cat.label,
      subtitle: cat.desc,
      variant: 'card',
      visible: true,
      selectedLinkedIds: type === 'linked_businesses' ? ctx.linkedBusinesses.map((l) => l.id) : undefined,
    };
    setBlocks((prev) => {
      if (insertIdx === undefined) return [...prev, newBlk];
      const next = [...prev];
      next.splice(insertIdx, 0, newBlk);
      return next;
    });
    setSelectedBlockId(newBlk.id);
  };

  const handleSaveOrSubmit = async (submitNow: boolean) => {
    if (!ctx) return;
    setSaving(true);
    try {
      const linkedIds = Array.from(
        new Set(blocks.flatMap((b) => b.selectedLinkedIds || []))
      );
      if (editingDesignId) {
        const res = await apiRequest<{ design: BrandDesign; createdNewVersion: boolean }>(
          `/brand-designs/${editingDesignId}`,
          {
            method: 'PATCH',
            body: {
              title: designTitle.trim() || `${ctx.brand.name} Customer Experience`,
              blocks,
              themeConfig,
              linkedListingIds: linkedIds,
              submitNow,
            },
          }
        );
        pushToast(
          'success',
          res.createdNewVersion
            ? `Created Version ${res.design.version} for Super Admin review`
            : submitNow
            ? `Version ${res.design.version} submitted for Super Admin approval`
            : 'Design draft saved'
        );
      } else {
        const res = await apiRequest<{ design: BrandDesign }>(`/brands/${ctx.brand.id}/designs`, {
          method: 'POST',
          body: {
            templateId,
            templateName,
            title: designTitle.trim() || `${ctx.brand.name} Customer Experience`,
            blocks,
            themeConfig,
            linkedListingIds: linkedIds,
            submitNow,
          },
        });
        pushToast(
          'success',
          submitNow
            ? `Version ${res.design.version} submitted for Super Admin approval`
            : 'Design draft saved'
        );
      }
      bumpDataVersion();
    } catch (err) {
      pushToast('error', 'Failed to save design', err instanceof ApiError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleResolveChangeRequest = async (cr: BrandDesignChangeRequest, status: 'resolved' | 'dismissed') => {
    try {
      await apiRequest(`/design-change-requests/${cr.id}`, {
        method: 'PATCH',
        body: { status, resolutionNote: status === 'resolved' ? 'Applied in Head Office Design Studio.' : 'Dismissed by Head Office.' },
      });
      pushToast('success', `Change request marked ${status}`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Action failed', err?.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`${enterprise.headOfficeName} · Customer-Facing Design Studio`}
        title="Brand Design Builder"
        subtitle="Select a brand, start from a pre-populated template (including linked businesses), drag and drop sections, and submit for Super Admin approval."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {ctx && (
              <>
                <button
                  type="button"
                  onClick={() => setStepMode('select_template')}
                  className="h-10 px-3.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer"
                >
                  Change Template
                </button>
                <button
                  type="button"
                  onClick={() => setStepMode(stepMode === 'view' ? 'builder' : 'view')}
                  className="h-10 px-3.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer"
                >
                  {stepMode === 'view' ? 'Back to Builder' : 'View Customer Design'}
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Step 1: Select Brand + Version Switcher */}
      <div className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-ink">1. Select Brand:</label>
          <select
            value={selectedBrandId}
            onChange={(e) => setSelectedBrandId(e.target.value)}
            className="h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm font-medium text-ink"
          >
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.category})
              </option>
            ))}
          </select>

          {ctx && (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-elevated border border-line font-mono text-xs font-semibold text-ink">
                v{editingDesignVersion}
              </span>
              <StatusIndicator status={editingDesignId ? editingDesignStatus : 'draft'} />
            </div>
          )}
        </div>

        {ctx && ctx.designs.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted">Versions:</span>
            {ctx.designs.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setEditingDesignId(d.id);
                  setEditingDesignStatus(d.status);
                  setEditingDesignVersion(d.version);
                  setDeclineReason(d.status === 'declined' ? d.decisionReason : null);
                  setDesignTitle(d.title);
                  setBlocks(d.blocks);
                  setThemeConfig(d.themeConfig || {});
                  setStepMode('builder');
                }}
                className={`px-2.5 py-1 rounded-lg border font-mono cursor-pointer ${
                  editingDesignId === d.id
                    ? 'border-accent bg-accent/10 text-accent font-semibold'
                    : 'border-line bg-elevated text-muted hover:text-ink'
                }`}
              >
                v{d.version} ({d.status === 'pending_approval' ? 'Pending' : d.status})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Super Admin Decline Reason Banner */}
      {declineReason && (
        <div className="p-4 rounded-2xl bg-danger/10 border border-danger/30 text-xs space-y-1">
          <div className="font-semibold text-danger flex items-center gap-1.5">
            <SolarIcon name="danger-circle" active size={16} />
            Design v{editingDesignVersion} was declined by Super Admin
          </div>
          <p className="text-ink">{declineReason}</p>
          <p className="text-muted">Correct the highlighted items in the builder below and resubmit for approval.</p>
        </div>
      )}

      {/* Version 2 Notice when editing an Approved Design */}
      {editingDesignId && editingDesignStatus === 'approved' && (
        <div className="p-4 rounded-2xl bg-accent/[0.06] border border-accent/30 text-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong className="text-ink">Version {editingDesignVersion} is currently Approved & Live.</strong>{' '}
            <span className="text-muted">
              Adding, removing, or modifying sections will create <strong>Version {editingDesignVersion + 1}</strong> and require fresh Super Admin approval before replacing v{editingDesignVersion}.
            </span>
          </div>
        </div>
      )}

      {/* Brand Admin Change Requests */}
      {openChangeRequests.length > 0 && (
        <div className="bg-surface border border-warning/35 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">
              Requested Changes from {ctx?.brand.name} Brand Admin ({openChangeRequests.length})
            </h3>
          </div>
          <div className="space-y-2">
            {openChangeRequests.map((cr) => (
              <div key={cr.id} className="p-3.5 rounded-xl bg-elevated border border-line flex flex-wrap items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-ink">
                    {cr.subject} <span className="text-muted font-normal">· Section: {cr.targetSection}</span>
                  </div>
                  <p className="text-muted mt-1">{cr.details}</p>
                  <div className="text-[11px] text-muted mt-1">
                    Requested by {cr.requestedByName} · {formatDateTime(cr.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResolveChangeRequest(cr, 'resolved')}
                    className="px-3 py-1.5 rounded-lg bg-accent text-white font-medium hover:bg-accent-hover cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveChangeRequest(cr, 'dismissed')}
                    className="px-3 py-1.5 rounded-lg border border-line bg-surface text-muted hover:text-ink cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Template Selection Step */}
      {ctx && stepMode === 'select_template' && (
        <div className="space-y-4">
          <div>
            <h2 className="font-editorial text-2xl text-ink">2. Choose a Pre-Populated Template for {ctx.brand.name}</h2>
            <p className="text-xs text-muted mt-0.5">
              Each template is automatically assembled from {ctx.brand.name}’s saved name, location, opening hours, services, and {ctx.linkedBusinesses.length} linked business(es).
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="p-6 rounded-2xl bg-surface border border-line hover:border-accent transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white" style={{ backgroundColor: tpl.accentColor }}>
                    <SolarIcon name="widget-2" active size={20} />
                  </div>
                  <h3 className="font-editorial text-2xl text-ink">{tpl.name}</h3>
                  <p className="text-xs text-muted leading-relaxed">{tpl.desc}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {tpl.blockTypes.map((bt) => (
                      <span key={bt} className="px-2 py-0.5 rounded-md bg-elevated border border-line text-[10px] text-muted capitalize">
                        {bt.replace('_', ' ')}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="w-full h-10 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  Use This Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* View Mode (Previewing Created / Approved / Submitted Design) */}
      {ctx && stepMode === 'view' && (
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="p-4 rounded-2xl bg-surface border border-line flex items-center justify-between gap-3 text-xs">
            <div>
              <strong className="text-ink">{designTitle}</strong> · Version {editingDesignVersion} · Template: {templateName}
            </div>
            <StatusIndicator status={editingDesignId ? editingDesignStatus : 'draft'} />
          </div>
          <BrandDesignPreviewCanvas
            design={{
              title: designTitle,
              version: editingDesignVersion,
              status: editingDesignStatus,
              blocks,
              themeConfig,
              linkedListingIds: [],
            }}
            ctx={ctx}
          />
        </div>
      )}

      {/* Drag-and-Drop Builder Mode */}
      {ctx && stepMode === 'builder' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Palette: Draggable Sections */}
          <aside className="lg:col-span-3 bg-surface border border-line rounded-2xl p-4 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-ink uppercase tracking-wider">Drag or Add Sections</h3>
              <p className="text-[11px] text-muted mt-0.5">Drag onto the canvas or click + to add.</p>
            </div>
            <div className="space-y-2">
              {SECTION_CATALOG.map((item) => (
                <div
                  key={item.type}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('application/x-meridian-block', item.type)}
                  className="p-2.5 rounded-xl bg-elevated border border-line hover:border-accent/50 flex items-center justify-between gap-2 cursor-grab"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <SolarIcon name={item.icon} size={15} className="text-accent shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink truncate">{item.label}</div>
                      <div className="text-[10px] text-muted truncate">{item.desc}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddBlock(item.type)}
                    className="w-6 h-6 rounded-lg bg-surface border border-line text-xs font-semibold text-ink hover:border-accent shrink-0 cursor-pointer"
                  >
                    +
                  </button>
                </div>
              ))}
            </div>
          </aside>

          {/* Center: Live Drag-and-Drop Canvas */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-surface border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <input
                value={designTitle}
                onChange={(e) => setDesignTitle(e.target.value)}
                placeholder="Customer-Facing Page Title..."
                className="flex-1 min-w-[200px] h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm font-semibold text-ink"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveOrSubmit(false)}
                  className="h-10 px-3.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                >
                  {editingDesignStatus === 'approved' ? `Save as v${editingDesignVersion + 1} Draft` : 'Save Draft'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveOrSubmit(true)}
                  className="h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {saving
                    ? 'Submitting...'
                    : editingDesignStatus === 'approved'
                    ? `Submit v${editingDesignVersion + 1} for Approval`
                    : 'Submit for Super Admin Approval'}
                </button>
              </div>
            </div>

            <BrandDesignPreviewCanvas
              interactive
              design={{
                title: designTitle,
                version: editingDesignVersion,
                status: editingDesignStatus,
                blocks,
                themeConfig,
                linkedListingIds: [],
              }}
              ctx={ctx}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onMoveBlock={handleMoveBlock}
              onRemoveBlock={(id) => setBlocks((prev) => prev.filter((b) => b.id !== id))}
              onToggleBlock={(id) =>
                setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, visible: !b.visible } : b)))
              }
              onDropCatalogType={handleAddBlock}
            />
          </div>

          {/* Right: Block & Linked Business Inspector */}
          <aside className="lg:col-span-3 bg-surface border border-line rounded-2xl p-4 space-y-4">
            <h3 className="text-xs font-semibold text-ink uppercase tracking-wider">Section Inspector</h3>
            {selectedBlock ? (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-ink mb-1">Section Heading</label>
                  <input
                    value={selectedBlock.title}
                    onChange={(e) =>
                      setBlocks((prev) =>
                        prev.map((b) => (b.id === selectedBlock.id ? { ...b, title: e.target.value } : b))
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg bg-elevated border border-line text-ink"
                  />
                </div>
                <div>
                  <label className="block font-medium text-ink mb-1">Subtitle / Directions</label>
                  <input
                    value={selectedBlock.subtitle || ''}
                    onChange={(e) =>
                      setBlocks((prev) =>
                        prev.map((b) => (b.id === selectedBlock.id ? { ...b, subtitle: e.target.value } : b))
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg bg-elevated border border-line text-ink"
                  />
                </div>
                {(selectedBlock.type === 'about' || selectedBlock.type === 'location') && (
                  <div>
                    <label className="block font-medium text-ink mb-1">Body Copy / Address</label>
                    <textarea
                      rows={3}
                      value={selectedBlock.content || ''}
                      onChange={(e) =>
                        setBlocks((prev) =>
                          prev.map((b) => (b.id === selectedBlock.id ? { ...b, content: e.target.value } : b))
                        )
                      }
                      className="w-full p-2.5 rounded-lg bg-elevated border border-line text-ink"
                    />
                  </div>
                )}

                {selectedBlock.type === 'linked_businesses' && (
                  <div className="space-y-2 pt-2 border-t border-line">
                    <label className="block font-medium text-ink">Included Linked Businesses</label>
                    {ctx.linkedBusinesses.length === 0 ? (
                      <p className="text-muted">No approved linked businesses for this brand yet.</p>
                    ) : (
                      ctx.linkedBusinesses.map((lb) => {
                        const checked = (selectedBlock.selectedLinkedIds || []).includes(lb.id);
                        return (
                          <label key={lb.id} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setBlocks((prev) =>
                                  prev.map((b) => {
                                    if (b.id !== selectedBlock.id) return b;
                                    const cur = b.selectedLinkedIds || [];
                                    return {
                                      ...b,
                                      selectedLinkedIds: e.target.checked
                                        ? [...cur, lb.id]
                                        : cur.filter((x) => x !== lb.id),
                                    };
                                  })
                                )
                              }
                              className="accent-[#D65D38]"
                            />
                            <span className="text-ink">{lb.name}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted">Click any section in the center canvas to edit its content.</p>
            )}

            <div className="pt-4 border-t border-line space-y-2 text-xs">
              <label className="block font-semibold text-ink">Brand Accent Color</label>
              <div className="flex items-center gap-2">
                {['#D65D38', '#1F7A54', '#2B5EA7', '#8C2D46', '#B46917'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setThemeConfig((prev) => ({ ...prev, accentColor: c }))}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full cursor-pointer ${
                      themeConfig.accentColor === c ? 'ring-2 ring-offset-2 ring-ink' : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 2. SUPER ADMIN BRAND DESIGN APPROVALS PAGE (/platform/brand-designs)
// ============================================================

/** Super Admin approval queue to inspect customer-facing brand designs and accept or decline with reason. */
export const SuperAdminBrandDesignsPage: React.FC = () => {
  const { dataVersion, pushToast, bumpDataVersion } = useApp();
  const [designs, setDesigns] = useState<BrandDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_approval' | 'approved' | 'declined'>('all');
  const [entTypeFilter, setEntTypeFilter] = useState<'all' | 'holding_group' | 'single_enterprise'>('all');

  const [inspectDesign, setInspectDesign] = useState<BrandDesign | null>(null);
  const [inspectCtx, setInspectCtx] = useState<BrandDesignContextPayload | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [deciding, setDeciding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ designs: BrandDesign[] }>('/brand-designs');
      setDesigns(res.designs);
    } catch (err: any) {
      setError(err?.message || 'Unable to load brand designs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const openInspect = async (d: BrandDesign) => {
    setInspectDesign(d);
    setDeclineReason('');
    try {
      const ctx = await apiRequest<BrandDesignContextPayload>(`/brands/${d.brandId}/designs`);
      setInspectCtx(ctx);
    } catch {
      setInspectCtx(null);
    }
  };

  const handleDecision = async (decision: 'approve' | 'decline') => {
    if (!inspectDesign) return;
    setDeciding(true);
    try {
      await apiRequest(`/brand-designs/${inspectDesign.id}/decision`, {
        method: 'POST',
        body: { decision, reason: declineReason.trim() },
      });
      pushToast(
        'success',
        decision === 'approve' ? `Approved v${inspectDesign.version} for ${inspectDesign.brandName}` : `Declined v${inspectDesign.version}`,
        decision === 'approve' ? 'Customer-facing design is now live.' : 'Decline reason sent back to Head Office.'
      );
      setInspectDesign(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Decision failed', err?.message);
    } finally {
      setDeciding(false);
    }
  };

  const filtered = designs.filter(
    (d) =>
      (statusFilter === 'all' || d.status === statusFilter) &&
      (entTypeFilter === 'all' || d.enterpriseType === entTypeFilter)
  );

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Customer-Facing Brand Governance"
        title="Brand Design Approvals"
        subtitle="Review, accept, or decline Head Office customer-facing brand designs and version 2+ updates."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          {(['all', 'pending_approval', 'approved', 'declined'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-xs font-medium rounded-xl border cursor-pointer ${
                statusFilter === st ? 'bg-ink text-surface border-ink' : 'bg-surface text-muted border-line hover:text-ink'
              }`}
            >
              {st === 'all' ? 'All Designs' : st.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter brand designs by enterprise type"
          value={entTypeFilter}
          onChange={(e) => setEntTypeFilter(e.target.value as any)}
          className="h-10 px-3.5 text-xs rounded-xl bg-surface border border-line text-ink"
        >
          <option value="all">All Enterprise Types</option>
          <option value="holding_group">Holding Groups</option>
          <option value="single_enterprise">Single Enterprises</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="widget-2"
          title="No brand designs match your filter"
          description="Submitted Head Office brand designs will appear here for Super Admin approval."
        />
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-5">Design & Template</th>
                  <th className="py-3.5 px-4">Brand & Enterprise</th>
                  <th className="py-3.5 px-4">Version</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Submitted By</th>
                  <th className="py-3.5 px-5 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filtered.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => openInspect(d)}
                    className="hover:bg-elevated/60 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-ink">{d.title}</div>
                      <div className="text-[11px] text-muted">{d.templateName} · {d.blocks.length} sections</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-medium text-ink">{d.brandName}</div>
                      <div className="text-[11px] text-muted">{d.enterpriseName}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-accent">v{d.version}</td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={d.status === 'pending_approval' ? 'pending' : d.status} label={d.status === 'pending_approval' ? 'Pending Approval' : undefined} />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-muted">{d.submittedByName || 'Draft'}</td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openInspect(d);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                      >
                        {d.status === 'pending_approval' ? 'Review Design' : 'Preview'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inspect & Approve/Decline Modal */}
      <Modal
        open={Boolean(inspectDesign)}
        onClose={() => setInspectDesign(null)}
        title={inspectDesign ? `${inspectDesign.title} (v${inspectDesign.version})` : 'Review Design'}
        description={inspectDesign ? `${inspectDesign.brandName} · ${inspectDesign.enterpriseName}` : undefined}
        size="xl"
        footer={
          inspectDesign && (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setInspectDesign(null)}
                className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                Close
              </button>
              {inspectDesign.status === 'pending_approval' && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    placeholder="Reason if declining (min 5 chars)..."
                    className="h-9 px-3 rounded-xl bg-elevated border border-line text-xs text-ink w-64"
                  />
                  <button
                    type="button"
                    disabled={deciding || declineReason.trim().length < 5}
                    onClick={() => handleDecision('decline')}
                    className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium disabled:opacity-45 cursor-pointer"
                  >
                    Decline with Reason
                  </button>
                  <button
                    type="button"
                    disabled={deciding}
                    onClick={() => handleDecision('approve')}
                    className="px-4 py-2 rounded-xl bg-success text-white text-xs font-medium disabled:opacity-45 cursor-pointer"
                  >
                    Approve Design
                  </button>
                </div>
              )}
            </div>
          )
        }
      >
        {inspectDesign && inspectCtx && (
          <div className="space-y-4">
            {inspectDesign.decisionReason && (
              <div className="p-3 rounded-xl bg-elevated border border-line text-xs text-ink">
                <strong>Decision Note:</strong> {inspectDesign.decisionReason}
              </div>
            )}
            <BrandDesignPreviewCanvas design={inspectDesign} ctx={inspectCtx} />
          </div>
        )}
      </Modal>
    </div>
  );
};

// ============================================================
// 3. ASSIGNED BRAND ADMIN VIEW + REQUEST CHANGES (/brand/:brandId/design)
// ============================================================

/** Read-only customer design showcase for Brand Admins with an embedded Request Changes workflow to Head Office. */
export const BrandAdminDesignViewPage: React.FC<{ brandId: string }> = ({ brandId }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [ctx, setCtx] = useState<BrandDesignContextPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reqOpen, setReqOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [targetSection, setTargetSection] = useState('Hero Showcase');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<BrandDesignContextPayload>(`/brands/${brandId}/designs`)
      .then((res) => setCtx(res))
      .catch((err) => setError(err?.message || 'Unable to load customer-facing design.'))
      .finally(() => setLoading(false));
  }, [brandId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !ctx) return <ErrorBanner message={error || 'Design unavailable.'} />;

  const activeDesign = ctx.designs.find((d) => d.status === 'approved') || ctx.designs[0] || null;

  const handleRequestChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest(`/brands/${brandId}/design-change-requests`, {
        method: 'POST',
        body: {
          subject: subject.trim(),
          details: details.trim(),
          targetSection,
          designId: activeDesign?.id || null,
        },
      });
      pushToast('success', 'Change request sent to Head Office', 'Head Office can update the design and submit for Super Admin approval.');
      setReqOpen(false);
      setSubject('');
      setDetails('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to send request', err?.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/brand/${brandId}/dashboard`)}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to {ctx.brand.name}
        </button>
      </div>

      <PageHeader
        kicker={`${ctx.brand.name} · Read-Only Brand View`}
        title="Customer-Facing Brand Design"
        subtitle="Managed by your Enterprise Head Office and approved by Super Admin. As an assigned Brand Admin, you can view the live design and request changes."
        action={
          <button
            type="button"
            onClick={() => setReqOpen(true)}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover cursor-pointer"
          >
            <SolarIcon name="pen-new-square" active size={17} />
            Request Design Changes
          </button>
        }
      />

      {activeDesign ? (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-surface border border-line flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-semibold text-ink">{activeDesign.title}</span>
              <span className="font-mono px-2 py-0.5 rounded bg-elevated border border-line text-accent">
                v{activeDesign.version}
              </span>
              <StatusIndicator status={activeDesign.status === 'pending_approval' ? 'pending' : activeDesign.status} />
            </div>
            <span className="text-muted">Template: {activeDesign.templateName}</span>
          </div>
          <BrandDesignPreviewCanvas design={activeDesign} ctx={ctx} />
        </div>
      ) : (
        <EmptyState
          icon="widget-2"
          title="No Customer-Facing Design Created Yet"
          description="Your Enterprise Head Office has not created a customer-facing design for this brand yet. You can submit a design change or creation request."
          action={
            <button
              type="button"
              onClick={() => setReqOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Request Design from Head Office
            </button>
          }
        />
      )}

      {ctx.changeRequests.length > 0 && (
        <section className="bg-surface border border-line rounded-2xl p-6 space-y-3">
          <h2 className="font-editorial text-2xl text-ink">Your Change Requests to Head Office</h2>
          <div className="divide-y divide-line text-xs">
            {ctx.changeRequests.map((cr) => (
              <div key={cr.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-ink">
                    {cr.subject} · <span className="text-muted font-normal">{cr.targetSection}</span>
                  </div>
                  <p className="text-muted mt-0.5">{cr.details}</p>
                  {cr.resolutionNote && (
                    <p className="text-success mt-1">Head Office Note: {cr.resolutionNote}</p>
                  )}
                </div>
                <StatusIndicator status={cr.status === 'open' ? 'pending' : cr.status === 'resolved' ? 'approved' : 'archived'} label={cr.status} />
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title="Request Customer-Facing Design Changes"
        description={`Send a structured change request to ${ctx.brand.enterpriseName} Head Office.`}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReqOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="request-design-change-form"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {submitting ? 'Sending...' : 'Submit Change Request'}
            </button>
          </>
        }
      >
        <form id="request-design-change-form" onSubmit={handleRequestChange} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Target Section</label>
            <select
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            >
              {SECTION_CATALOG.map((s) => (
                <option key={s.type} value={s.label}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Request Subject *</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Update weekend hours and highlight new spa package"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Requested Changes *</label>
            <textarea
              required
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe the exact updates Head Office should apply to the design..."
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

