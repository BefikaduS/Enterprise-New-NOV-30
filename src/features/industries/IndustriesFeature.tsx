import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest } from '../../services/api';
import {
  ActionMenu,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import type { Enterprise, IndustryGroup } from '../../types/domain';

// ============================================================
// SMART INDUSTRY SUBCATEGORY RECOMMENDATIONS
// ============================================================

const INDUSTRY_SUBCATEGORY_SUGGESTIONS: Array<{ keywords: string[]; suggestions: string[] }> = [
  {
    keywords: ['bank', 'financ', 'credit', 'fintech', 'insur', 'capital', 'micro'],
    suggestions: [
      'Commercial Banks',
      'Private & Retail Banks',
      'Islamic / Interest-Free Banks',
      'Microfinance Institutions',
      'Insurance & Reinsurance',
      'Investment & Capital Markets',
      'Digital Payments & Fintech',
    ],
  },
  {
    keywords: ['hotel', 'hospit', 'resort', 'tour', 'dining', 'restaur', 'leisure'],
    suggestions: [
      'Luxury Hotels & Resorts',
      'Boutique & Eco Lodges',
      'Fine Dining & Restaurants',
      'Wellness Spas & Retreats',
      'Conference & Event Venues',
      'Clubs & Recreation',
    ],
  },
  {
    keywords: ['health', 'medic', 'hosp', 'pharm', 'clinic', 'bio', 'well'],
    suggestions: [
      'General & Specialty Hospitals',
      'Diagnostic & Imaging Centers',
      'Pharmaceutical Manufacturing',
      'Outpatient Clinics',
      'Medical Devices & Supply',
      'Telehealth Services',
    ],
  },
  {
    keywords: ['tech', 'telecom', 'soft', 'cloud', 'digital', 'data', 'cyber', 'it'],
    suggestions: [
      'Telecommunications Operators',
      'Enterprise Software & SaaS',
      'Cloud & Data Centers',
      'Cybersecurity Services',
      'IT Infrastructure & Networking',
      'AI & Data Analytics',
    ],
  },
  {
    keywords: ['real estate', 'propert', 'construct', 'build', 'develop', 'housing'],
    suggestions: [
      'Commercial Office Towers',
      'Residential Communities',
      'Mixed-Use Developments',
      'Industrial & Warehouse Parks',
      'Property Management',
      'Civil Engineering & Contracting',
    ],
  },
  {
    keywords: ['agri', 'farm', 'food', 'bever', 'coffee', 'agro'],
    suggestions: [
      'Coffee & Export Processing',
      'Beverage & Bottling',
      'Commercial Farming',
      'Dairy & Livestock',
      'Agro-Processing & Packaging',
      'Cold Chain Storage',
    ],
  },
  {
    keywords: ['energ', 'power', 'utilit', 'solar', 'mining', 'oil', 'gas', 'water'],
    suggestions: [
      'Renewable & Solar Power',
      'Hydroelectric & Grid Operations',
      'Mineral Exploration & Mining',
      'Water Treatment & Utilities',
      'Fuel Distribution',
      'Industrial Energy Services',
    ],
  },
  {
    keywords: ['logist', 'transp', 'freight', 'aviat', 'ship', 'cargo', 'mobil'],
    suggestions: [
      'Air Cargo & Aviation',
      'Freight Forwarding & Customs',
      'Cold-Chain Logistics',
      'Fleet & Passenger Transport',
      'Warehousing & Fulfillment',
      'Dry Port Operations',
    ],
  },
  {
    keywords: ['educat', 'school', 'univ', 'train', 'acad', 'learn'],
    suggestions: [
      'Higher Education & Universities',
      'K-12 Private Academies',
      'Vocational & Technical Institutes',
      'Corporate Executive Training',
      'EdTech & Digital Learning',
    ],
  },
  {
    keywords: ['retail', 'comm', 'mall', 'trade', 'consum', 'supermarket'],
    suggestions: [
      'Supermarkets & Hypermarkets',
      'Shopping Malls & Retail Parks',
      'E-Commerce & Marketplaces',
      'Specialty & Luxury Retail',
      'Wholesale Distribution',
    ],
  },
  {
    keywords: ['manufact', 'industr', 'factory', 'textil', 'cement', 'steel'],
    suggestions: [
      'Textiles & Apparel',
      'Construction Materials & Cement',
      'Consumer Goods & FMCG',
      'Metal & Machinery Fabrication',
      'Packaging & Paper Products',
    ],
  },
];

export function getRecommendedSubcategories(industryName: string, existingNames: string[] = []): string[] {
  const query = industryName.trim().toLowerCase();
  const existingSet = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  const matched: string[] = [];

  if (query.length >= 2) {
    for (const group of INDUSTRY_SUBCATEGORY_SUGGESTIONS) {
      if (group.keywords.some((kw) => query.includes(kw))) {
        for (const s of group.suggestions) {
          if (!existingSet.has(s.toLowerCase()) && !matched.includes(s)) {
            matched.push(s);
          }
        }
      }
    }
  }

  if (matched.length === 0) {
    const cleanLabel = industryName.trim() || 'Enterprise';
    const defaults = [
      `Core ${cleanLabel} Operations`,
      'Regional & Branch Services',
      'Enterprise Advisory & Support',
      'Commercial Distribution',
      'Specialized Venues & Facilities',
    ];
    for (const s of defaults) {
      if (!existingSet.has(s.toLowerCase())) matched.push(s);
    }
  }

  return matched.slice(0, 6);
}

// ============================================================
// DEDICATED FULL-PAGE: CREATE INDUSTRY & SUBCATEGORIES
// ============================================================

export const CreateIndustryPage: React.FC = () => {
  const { navigate, pushToast, bumpDataVersion } = useApp();
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subcategories, setSubcategories] = useState<string[]>([]);
  const [subDraft, setSubDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recommendations = useMemo(
    () => getRecommendedSubcategories(name, subcategories),
    [name, subcategories]
  );

  const addSubcategory = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    if (subcategories.some((s) => s.toLowerCase() === clean.toLowerCase())) return;
    setSubcategories((prev) => [...prev, clean]);
    setSubDraft('');
  };

  const removeSubcategory = (target: string) => {
    setSubcategories((prev) => prev.filter((s) => s !== target));
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/industries', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim(),
          subcategories,
        },
      });
      pushToast('success', `${name.trim()} created`, `${subcategories.length} subcategories registered in the directory.`);
      bumpDataVersion();
      navigate('/platform/industries');
    } catch (err: any) {
      setError(err?.message || 'We could not save this industry right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-xs text-muted">
        <button
          type="button"
          onClick={() => navigate('/platform/industries')}
          className="inline-flex items-center gap-1.5 hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to Industries
        </button>
      </div>

      <PageHeader
        kicker="Organization · New Classification"
        title="Add Industry & Subcategories"
        subtitle="Define a global industry sector and organize its subcategories. If you leave subcategories empty, tailored suggestions will appear automatically."
      />

      {/* Step bar */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { num: 1 as const, label: '1. Industry & Subcategories' },
          { num: 2 as const, label: '2. Final Review' },
        ].map((st) => (
          <button
            key={st.num}
            type="button"
            onClick={() => {
              if (st.num === 1 || name.trim().length >= 2) setStep(st.num);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              step === st.num
                ? 'border-accent bg-accent/[0.06] text-ink'
                : 'border-line bg-surface text-muted hover:text-ink'
            }`}
          >
            <div className={`h-1 rounded-full mb-2 ${step >= st.num ? 'bg-accent' : 'bg-line'}`} />
            <div className="text-xs font-semibold">{st.label}</div>
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} />}

      {step === 1 ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-surface border border-line rounded-2xl p-6 space-y-6"
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="ind-name" className="block text-xs font-medium text-ink mb-1.5">
                Industry name *
              </label>
              <input
                id="ind-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Financial Services & Banks, Energy & Utilities, Healthcare"
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="ind-desc" className="block text-xs font-medium text-ink mb-1.5">
                Sector description
              </label>
              <textarea
                id="ind-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what types of enterprises belong in this industry..."
                className="w-full p-3.5 rounded-xl bg-elevated border border-line text-sm text-ink focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Subcategory Builder */}
          <div className="pt-4 border-t border-line space-y-4">
            <div>
              <label htmlFor="ind-sub" className="block text-xs font-medium text-ink mb-1.5">
                Subcategories
              </label>
              <div className="flex gap-2">
                <input
                  id="ind-sub"
                  value={subDraft}
                  onChange={(e) => setSubDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSubcategory(subDraft);
                    }
                  }}
                  placeholder="Type a subcategory and press Add (e.g. Commercial Banks)"
                  className="flex-1 h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink focus:outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => addSubcategory(subDraft)}
                  className="px-4 h-11 rounded-xl bg-ink text-surface text-xs font-medium hover:opacity-90 cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
            </div>

            {/* Added Subcategories */}
            {subcategories.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {subcategories.map((sub) => (
                  <span
                    key={sub}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-ink"
                  >
                    <span>{sub}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${sub}`}
                      onClick={() => removeSubcategory(sub)}
                      className="text-muted hover:text-danger cursor-pointer"
                    >
                      <SolarIcon name="close-circle" size={14} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-accent/40 bg-accent/[0.04] space-y-3">
                <div className="flex items-start gap-2.5">
                  <SolarIcon name="stars-minimalistic" active size={18} className="text-accent mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-ink">
                      {name.trim()
                        ? `No subcategories yet — recommended for "${name.trim()}"`
                        : 'No subcategories added yet — enter an industry name to get smart suggestions'}
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      Click any suggested subcategory below to include it immediately, or add all at once.
                    </p>
                  </div>
                </div>
                {recommendations.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {recommendations.map((rec) => (
                      <button
                        key={rec}
                        type="button"
                        onClick={() => addSubcategory(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line hover:border-accent text-xs font-medium text-ink transition-colors cursor-pointer"
                      >
                        <SolarIcon name="add-circle" size={14} className="text-accent" />
                        {rec}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSubcategories((prev) => Array.from(new Set([...prev, ...recommendations])))}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-accent hover:underline cursor-pointer"
                    >
                      Add all suggestions
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Additional recommendations even after adding some */}
            {subcategories.length > 0 && recommendations.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs text-muted">More related suggestions:</div>
                <div className="flex flex-wrap gap-2">
                  {recommendations.slice(0, 4).map((rec) => (
                    <button
                      key={rec}
                      type="button"
                      onClick={() => addSubcategory(rec)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-elevated border border-line hover:border-accent text-xs text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      <SolarIcon name="add-circle" size={13} className="text-accent" />
                      {rec}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate('/platform/industries')}
              className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (name.trim().length < 2) {
                  setError('Please enter an industry name with at least 2 characters.');
                  return;
                }
                setError(null);
                setStep(2);
              }}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Continue to Final Review
            </button>
          </div>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          {/* Editable Section 1: Industry Details */}
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <SolarIcon name="widget-2" active size={18} className="text-accent" />
                <h2 className="font-editorial text-xl text-ink">Industry Details</h2>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                <SolarIcon name="pen-new-square" size={14} />
                Edit details
              </button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-muted">Industry Name</dt>
                <dd className="font-semibold text-ink mt-0.5 text-sm">{name}</dd>
              </div>
              <div>
                <dt className="text-muted">Description</dt>
                <dd className="text-ink mt-0.5">{description || 'No description provided'}</dd>
              </div>
            </dl>
          </div>

          {/* Editable Section 2: Subcategories */}
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <SolarIcon name="layers-minimalistic" active size={18} className="text-accent" />
                <h2 className="font-editorial text-xl text-ink">Subcategories ({subcategories.length})</h2>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
              >
                <SolarIcon name="pen-new-square" size={14} />
                Edit subcategories
              </button>
            </div>
            {subcategories.length === 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs text-muted">
                  No subcategories selected yet. You can create the industry now or add a quick recommendation below:
                </p>
                <div className="flex flex-wrap gap-2">
                  {recommendations.slice(0, 4).map((rec) => (
                    <button
                      key={rec}
                      type="button"
                      onClick={() => addSubcategory(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-elevated border border-line hover:border-accent text-xs text-ink cursor-pointer"
                    >
                      <SolarIcon name="add-circle" size={13} className="text-accent" />
                      {rec}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {subcategories.map((sub) => (
                  <span
                    key={sub}
                    className="px-3 py-1 rounded-lg bg-elevated border border-line text-xs font-medium text-ink"
                  >
                    {sub}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
            >
              Back to Edit
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="px-6 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Creating industry...' : 'Create Industry'}
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
};

// ============================================================
// INDUSTRIES DIRECTORY PAGE
// ============================================================

export const IndustriesFeature: React.FC = () => {
  const { navigate, dataVersion, pushToast, bumpDataVersion, hasPerm } = useApp();
  const [industries, setIndustries] = useState<IndustryGroup[]>([]);
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryGroup | null>(null);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [enterprises, setEnterprises] = useState<Enterprise[]>([]);
  const [structureFilter, setStructureFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editInd, setEditInd] = useState<IndustryGroup | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAddSub, setEditAddSub] = useState('');

  const loadIndustries = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: IndustryGroup[] }>('/industries');
      setIndustries(res.items);
      const params = new URLSearchParams(window.location.search);
      const urlInd = params.get('industry');
      const urlSub = params.get('subcategory');
      if (urlInd) {
        const found = res.items.find((i) => i.id === urlInd);
        if (found) {
          setSelectedIndustry(found);
          if (urlSub) setSelectedSubId(urlSub);
        }
      } else if (selectedIndustry) {
        const refreshed = res.items.find((i) => i.id === selectedIndustry.id);
        if (refreshed) setSelectedIndustry(refreshed);
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load industry directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIndustries();
  }, [dataVersion]);

  useEffect(() => {
    if (!selectedIndustry) return;
    const qs = new URLSearchParams({ industryId: selectedIndustry.id });
    if (selectedSubId) qs.set('subcategoryId', selectedSubId);
    if (structureFilter !== 'all') qs.set('type', structureFilter);
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    apiRequest<{ items: Enterprise[] }>(`/enterprises?${qs.toString()}`)
      .then((r) => setEnterprises(r.items))
      .catch(() => setEnterprises([]));
  }, [selectedIndustry, selectedSubId, structureFilter, statusFilter, dataVersion]);

  const handleQuickAddSubcategory = async (ind: IndustryGroup, subName: string) => {
    try {
      await apiRequest(`/industries/${ind.id}`, {
        method: 'PATCH',
        body: { newSubcategory: subName },
      });
      pushToast('success', `Added "${subName}"`, `Saved under ${ind.name}.`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Could not add subcategory', err.message);
    }
  };

  const handleSaveIndustryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInd) return;
    try {
      await apiRequest(`/industries/${editInd.id}`, {
        method: 'PATCH',
        body: {
          name: editName,
          description: editDesc,
          ...(editAddSub.trim() ? { newSubcategory: editAddSub.trim() } : {}),
        },
      });
      pushToast('success', 'Industry classification updated');
      setEditInd(null);
      setEditAddSub('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Update failed', err.message);
    }
  };

  const handleReorder = async (ind: IndustryGroup, direction: -1 | 1) => {
    try {
      await apiRequest(`/industries/${ind.id}`, {
        method: 'PATCH',
        body: { sortOrder: Math.max(1, ind.sortOrder + direction) },
      });
      bumpDataVersion();
    } catch {
      // ignore
    }
  };

  const editRecommendations = useMemo(() => {
    if (!editInd) return [];
    return getRecommendedSubcategories(
      editName || editInd.name,
      editInd.subcategories.map((s) => s.name)
    );
  }, [editInd, editName]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Organization · Separate Classification Dimension"
        title={selectedIndustry ? selectedIndustry.name : 'Industries'}
        subtitle={
          selectedIndustry
            ? selectedIndustry.description
            : 'Enterprise structure and industry classification operate independently. Select any industry or banking subcategory to explore matching enterprises.'
        }
        action={
          selectedIndustry ? (
            <div className="flex items-center gap-2">
              {hasPerm('industry.manage') && (
                <button
                  type="button"
                  onClick={() => {
                    setEditInd(selectedIndustry);
                    setEditName(selectedIndustry.name);
                    setEditDesc(selectedIndustry.description);
                    setEditAddSub('');
                  }}
                  className="h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                >
                  Add subcategory
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedIndustry(null);
                  setSelectedSubId(null);
                }}
                className="h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                All industries
              </button>
            </div>
          ) : (
            hasPerm('industry.manage') && (
              <button
                type="button"
                onClick={() => navigate('/platform/industries/new')}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                <SolarIcon name="add-circle" active size={16} />
                Add industry
              </button>
            )
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadIndustries} />}

      {loading ? (
        <SkeletonRows rows={6} />
      ) : !selectedIndustry ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {industries.map((ind) => {
            const emptyRecs = ind.subcategories.length === 0 ? getRecommendedSubcategories(ind.name, []) : [];
            return (
              <div
                key={ind.id}
                className="p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIndustry(ind);
                        setSelectedSubId(null);
                      }}
                      className="text-left group cursor-pointer"
                    >
                      <h2 className="font-editorial text-2xl text-ink group-hover:text-accent transition-colors">
                        {ind.name}
                      </h2>
                      <div className="text-xs text-muted tabular-nums mt-0.5">
                        {ind.enterpriseCount} {ind.enterpriseCount === 1 ? 'enterprise' : 'enterprises'} · {ind.subcategories.length} subcategories
                      </div>
                    </button>
                    {hasPerm('industry.manage') && (
                      <ActionMenu
                        ariaLabel={`Manage ${ind.name}`}
                        items={[
                          {
                            label: 'Open enterprise table',
                            icon: 'eye',
                            onClick: () => {
                              setSelectedIndustry(ind);
                              setSelectedSubId(null);
                            },
                          },
                          {
                            label: 'Edit industry / add subcategory',
                            icon: 'pen-new-square',
                            onClick: () => {
                              setEditInd(ind);
                              setEditName(ind.name);
                              setEditDesc(ind.description);
                              setEditAddSub('');
                            },
                          },
                          {
                            label: 'Move up in order',
                            icon: 'arrow-up',
                            onClick: () => handleReorder(ind, -1),
                          },
                          {
                            label: 'Archive industry',
                            icon: 'archive-minimalistic',
                            destructive: true,
                            dividerBefore: true,
                            onClick: async () => {
                              await apiRequest(`/industries/${ind.id}`, {
                                method: 'PATCH',
                                body: { archived: true },
                              });
                              pushToast('info', `${ind.name} archived`);
                              bumpDataVersion();
                            },
                          },
                        ]}
                      />
                    )}
                  </div>
                  <p className="text-xs text-muted mt-2.5 leading-relaxed">{ind.description}</p>
                </div>

                <div className="mt-4 pt-3.5 border-t border-line">
                  {ind.subcategories.length > 0 ? (
                    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                      {ind.subcategories.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedIndustry(ind);
                            setSelectedSubId(sub.id);
                          }}
                          className="text-xs text-muted hover:text-accent transition-colors cursor-pointer"
                        >
                          {sub.name}
                          {sub.enterpriseCount > 0 && (
                            <span className="ml-1 tabular-nums text-ink">({sub.enterpriseCount})</span>
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium text-accent flex items-center gap-1">
                        <SolarIcon name="stars-minimalistic" active size={13} />
                        No subcategories yet · Recommended:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {emptyRecs.slice(0, 3).map((rec) => (
                          <button
                            key={rec}
                            type="button"
                            disabled={!hasPerm('industry.manage')}
                            onClick={() => handleQuickAddSubcategory(ind, rec)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-elevated border border-line hover:border-accent text-[11px] text-ink cursor-pointer disabled:opacity-60"
                          >
                            <SolarIcon name="add-circle" size={12} className="text-accent" />
                            {rec}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Subcategory filter bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface border border-line">
              <button
                type="button"
                onClick={() => setSelectedSubId(null)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  !selectedSubId ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                All {selectedIndustry.name}
              </button>
              {selectedIndustry.subcategories.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubId(sub.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    selectedSubId === sub.id ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {sub.name}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter by structure"
                value={structureFilter}
                onChange={(e) => setStructureFilter(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface border border-line text-xs text-ink"
              >
                <option value="all">All structures</option>
                <option value="holding_group">Holding Groups</option>
                <option value="single_enterprise">Single Enterprises</option>
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-xl bg-surface border border-line text-xs text-ink"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          {selectedIndustry.subcategories.length === 0 && hasPerm('industry.manage') && (
            <div className="p-4 rounded-xl border border-dashed border-accent/40 bg-accent/[0.04] space-y-2.5">
              <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <SolarIcon name="stars-minimalistic" active size={16} className="text-accent" />
                Recommended subcategories for {selectedIndustry.name}
              </div>
              <div className="flex flex-wrap gap-2">
                {getRecommendedSubcategories(selectedIndustry.name, []).map((rec) => (
                  <button
                    key={rec}
                    type="button"
                    onClick={() => handleQuickAddSubcategory(selectedIndustry, rec)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line hover:border-accent text-xs font-medium text-ink cursor-pointer"
                  >
                    <SolarIcon name="add-circle" size={14} className="text-accent" />
                    {rec}
                  </button>
                ))}
              </div>
            </div>
          )}

          {enterprises.length === 0 ? (
            <EmptyState
              icon="widget-2"
              title="No enterprises in this classification"
              description="No active enterprises currently match the selected subcategory and filters."
            />
          ) : (
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                      <th className="py-3.5 px-6">Enterprise</th>
                      <th className="py-3.5 px-4">Structure</th>
                      <th className="py-3.5 px-4">Subcategory</th>
                      <th className="py-3.5 px-4">Subscription</th>
                      <th className="py-3.5 px-4">Location</th>
                      <th className="py-3.5 px-6">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {enterprises.map((e) => (
                      <tr
                        key={e.id}
                        onClick={() => navigate(`/platform/enterprises/${e.id}`)}
                        className="hover:bg-elevated/60 cursor-pointer"
                      >
                        <td className="py-3.5 px-6">
                          <div className="font-semibold text-ink">{e.displayName}</div>
                          <div className="text-xs font-mono text-muted">{e.code}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink">
                          {e.type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted">{e.subcategoryName || e.primaryCategory}</td>
                        <td className="py-3.5 px-4 text-xs text-ink">{e.subscriptionPlanName}</td>
                        <td className="py-3.5 px-4 text-xs text-muted">{e.city}, {e.country}</td>
                        <td className="py-3.5 px-6">
                          <StatusIndicator status={e.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Industry & Add Subcategory Modal */}
      <Modal
        open={Boolean(editInd)}
        onClose={() => setEditInd(null)}
        title={`Edit ${editInd?.name || 'industry'}`}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditInd(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="edit-ind-form"
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Save changes
            </button>
          </>
        }
      >
        <form id="edit-ind-form" onSubmit={handleSaveIndustryEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Industry name</label>
            <input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Add new subcategory</label>
            <input
              value={editAddSub}
              onChange={(e) => setEditAddSub(e.target.value)}
              placeholder="e.g. Islamic / Interest-Free Banks"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          {editRecommendations.length > 0 && (
            <div className="p-3.5 rounded-xl bg-elevated border border-line space-y-2">
              <div className="text-[11px] font-medium text-muted flex items-center gap-1.5">
                <SolarIcon name="stars-minimalistic" active size={14} className="text-accent" />
                Recommended subcategories for {editName || editInd?.name}:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {editRecommendations.map((rec) => (
                  <button
                    key={rec}
                    type="button"
                    onClick={() => setEditAddSub(rec)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-line hover:border-accent text-xs text-ink cursor-pointer"
                  >
                    <SolarIcon name="add-circle" size={12} className="text-accent" />
                    {rec}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
};

// ============================================================
// BUSINESS CATEGORIES & OPERATIONAL MODULE CATALOG (WITH BANKS SUBCATEGORIES)
// ============================================================

const CATEGORY_MODULES = [
  {
    name: 'Banks & Financial Services',
    icon: 'banknote-2',
    industryId: 'ind-fin',
    modules: ['Branch Listings', 'Services', 'Operating Hours', 'Contact Channels', 'ATM & Location Directories'],
    note: 'Directory governance across commercial, retail, Islamic, microfinance, and investment banking — regulated transactions are excluded by platform policy.',
  },
  {
    name: 'Hotels and Resorts',
    icon: 'bed',
    industryId: 'ind-hosp',
    modules: ['Rooms', 'Room Types', 'Inventory', 'Availability', 'Rates', 'Bookings', 'Guest Management', 'Check-in / Check-out', 'Hotel Services'],
    note: 'Enabled for Sheraton, Haile Resort, and Kuriftu properties.',
  },
  {
    name: 'Fine Dining and Restaurants',
    icon: 'plate',
    industryId: 'ind-hosp',
    modules: ['Menus', 'Categories', 'Menu Items', 'Reservations', 'Tables', 'Availability', 'Operating Hours'],
    note: 'Active operational module suite for Stagioni Restaurant.',
  },
  {
    name: 'Spas',
    icon: 'bath',
    industryId: 'ind-hosp',
    modules: ['Treatments', 'Appointments', 'Therapists', 'Service Duration', 'Availability'],
    note: 'Active operational suite for Aqua Spa under Sheraton.',
  },
  {
    name: 'Clubs and Leisure',
    icon: 'cup-star',
    industryId: 'ind-hosp',
    modules: ['Events', 'Memberships', 'Reservations', 'Capacity', 'Access Management'],
    note: 'Active operational suite for Club under Sheraton.',
  },
  {
    name: 'Telecoms',
    icon: 'transmission',
    industryId: 'ind-tech',
    modules: ['Service Catalog', 'Packages', 'Branch Locations', 'Coverage Information', 'Customer Support Channels'],
    note: 'Enabled for EthioHorizon Holdings and Ethio Telecom Enterprise.',
  },
  {
    name: 'Real Estate',
    icon: 'home-smile-angle',
    industryId: 'ind-real',
    modules: ['Property Listings', 'Property Types', 'Availability', 'Property Managers', 'Viewing Appointments'],
    note: 'Enabled for Noah Real Estate property galleries.',
  },
];

export const BusinessCategoriesPage: React.FC = () => {
  const { navigate, dataVersion, hasPerm } = useApp();
  const [industries, setIndustries] = useState<IndustryGroup[]>([]);

  useEffect(() => {
    apiRequest<{ items: IndustryGroup[] }>('/industries')
      .then((res) => setIndustries(res.items))
      .catch(() => {});
  }, [dataVersion]);

  const banksIndustry = industries.find((i) => i.id === 'ind-fin' || i.name.toLowerCase().includes('bank'));

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Organization · Reusable Operational Modules"
        title="Business Categories"
        subtitle="Operational modules and sector subcategories governing what features can be enabled for each brand, branch, or venue."
        action={
          hasPerm('industry.manage') && (
            <button
              type="button"
              onClick={() => navigate('/platform/industries/new')}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              <SolarIcon name="add-circle" active size={16} />
              Add industry & subcategories
            </button>
          )
        }
      />

      {/* Highlighted Banks Subcategories Showcase */}
      {banksIndustry && (
        <div className="p-6 rounded-2xl bg-surface border border-line space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-accent/10 border border-accent/25 flex items-center justify-center text-accent shrink-0">
                <SolarIcon name="banknote-2" active size={22} />
              </div>
              <div>
                <h2 className="font-editorial text-2xl text-ink">Banks & Financial Services Subcategories</h2>
                <p className="text-xs text-muted mt-0.5">
                  Click any banking subcategory below to filter enterprises registered under {banksIndustry.name}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/platform/industries?industry=${banksIndustry.id}`)}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              Open Banking directory →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {banksIndustry.subcategories.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => navigate(`/platform/industries?industry=${banksIndustry.id}&subcategory=${sub.id}`)}
                className="text-left p-3.5 rounded-xl bg-elevated border border-line hover:border-accent/60 transition-colors cursor-pointer group"
              >
                <div className="text-xs font-semibold text-ink group-hover:text-accent transition-colors">
                  {sub.name}
                </div>
                <div className="text-[11px] text-muted mt-1 tabular-nums">
                  {sub.enterpriseCount} {sub.enterpriseCount === 1 ? 'enterprise' : 'enterprises'}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {CATEGORY_MODULES.map((cat) => {
          const linkedInd = industries.find((i) => i.id === cat.industryId);
          return (
            <div key={cat.name} className="p-6 rounded-2xl bg-surface border border-line flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-elevated border border-line flex items-center justify-center text-accent mb-4">
                  <SolarIcon name={cat.icon} active size={20} />
                </div>
                <h2 className="font-editorial text-2xl text-ink">{cat.name}</h2>
                <p className="text-xs text-muted mt-1.5 leading-relaxed">{cat.note}</p>
                <div className="mt-4 pt-3.5 border-t border-line text-xs text-ink leading-relaxed">
                  <div className="text-[11px] text-muted mb-1">Operational Modules</div>
                  {cat.modules.join(' · ')}
                </div>
                {linkedInd && linkedInd.subcategories.length > 0 && (
                  <div className="mt-3.5 pt-3 border-t border-line">
                    <div className="text-[11px] text-muted mb-1.5">Sector Subcategories</div>
                    <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                      {linkedInd.subcategories.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => navigate(`/platform/industries?industry=${linkedInd.id}&subcategory=${s.id}`)}
                          className="text-xs text-accent hover:underline cursor-pointer"
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
