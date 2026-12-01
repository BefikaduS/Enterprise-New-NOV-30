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
import { apiRequest, ApiError, downloadCsvExport } from '../../services/api';
import {
  ActionMenu,
  CapacityBar,
  EditorialCover,
  ErrorBanner,
  formatCurrency,
  formatDateShort,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import { AssignManagerModal, type AssignTarget } from '../../components/feedback/AssignManagerModal';
import type { Brand, Branch, Enterprise, UserProfile } from '../../types/domain';

interface HailePayload {
  enterprise: Enterprise;
  brands: Brand[];
  branches: Branch[];
  administrators: UserProfile[];
  activities: any[];
}

// ============================================================
// DEDICATED FULL-PAGE BRANCH CREATION WIZARD WITH EDITABLE FINAL REVIEW
// ============================================================

const AVAILABLE_RESORT_SERVICES = [
  'Rooms & Suites',
  'Lakefront Dining',
  'Conference Halls',
  'Spa & Wellness',
  'Airport Shuttle',
  'Pool & Fitness Club',
];

export const CreateBranchPage: React.FC<{ enterpriseId: string }> = ({ enterpriseId }) => {
  const { navigate, pushToast, bumpDataVersion } = useApp();
  const [data, setData] = useState<HailePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(1);
  const [returnToReview, setReturnToReview] = useState(false);

  const [cName, setCName] = useState('');
  const [cCity, setCCity] = useState('');
  const [cCountry, setCCountry] = useState('Ethiopia');
  const [cAddress, setCAddress] = useState('');
  const [cRelativeLoc, setCRelativeLoc] = useState('');
  const [cLat, setCLat] = useState<number | null>(7.0558);
  const [cLng, setCLng] = useState<number | null>(38.4682);
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('+251 46 220 9000');
  const [cManagerId, setCManagerId] = useState('');
  const [cIsHq, setCIsHq] = useState(false);
  const [cAllowBrandCreation, setCAllowBrandCreation] = useState(false);
  const [cRooms, setCRooms] = useState(90);
  const [cServices, setCServices] = useState<string[]>(['Rooms & Suites', 'Lakefront Dining', 'Conference Halls']);
  const [cError, setCError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<HailePayload>(`/enterprises/${enterpriseId}`)
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [enterpriseId]);

  if (loading) return <SkeletonRows rows={5} />;
  if (!data) return <ErrorBanner message="Unable to load enterprise branch capacity." />;

  const { enterprise, brands, branches, administrators } = data;
  const primaryBrand = brands[0];
  const currentHq = branches.find((b) => b.isHeadquarters);
  const remainingCap = Math.max(0, enterprise.maxBranches - branches.length);
  const selectedManager = administrators.find((a) => a.id === cManagerId);

  const toggleService = (svc: string) => {
    setCServices((prev) => (prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]));
  };

  const validateCurrentStep = (): boolean => {
    setCError(null);
    if (step === 1 && (!cName.trim() || !cCity.trim() || !cAddress.trim())) {
      setCError('Please enter the branch name, city, and physical address before continuing.');
      return false;
    }
    if (step === 2 && !cEmail.includes('@')) {
      setCError('Please enter a valid contact email address for this branch.');
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    if (returnToReview) {
      setReturnToReview(false);
      setStep(4);
    } else {
      setStep((s) => Math.min(4, s + 1));
    }
  };

  const jumpToEdit = (targetStep: number) => {
    setCError(null);
    setReturnToReview(true);
    setStep(targetStep);
  };

  const handleCreateBranch = async () => {
    setCError(null);
    setSubmitting(true);
    try {
      await apiRequest(`/enterprises/${enterprise.id}/branches`, {
        method: 'POST',
        body: {
          name: cName.trim(),
          city: cCity.trim(),
          country: cCountry.trim() || 'Ethiopia',
          address: cAddress.trim(),
          relativeLocation: cRelativeLoc.trim(),
          latitude: cLat,
          longitude: cLng,
          contactEmail: cEmail.trim(),
          contactPhone: cPhone.trim(),
          managerId: cManagerId || null,
          isHeadquarters: cIsHq,
          allowBrandCreation: cAllowBrandCreation,
          roomCount: cRooms,
          enabledServices: cServices.length > 0 ? cServices : ['Rooms & Suites'],
        },
      });
      pushToast('success', `${cName} created`, `Added under ${primaryBrand?.name || enterprise.displayName}.`);
      bumpDataVersion();
      navigate(`/enterprise/${enterprise.id}/branches`);
    } catch (err) {
      setCError(err instanceof ApiError ? err.message : 'Unable to create branch right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels = ['Identity & Location', 'Contact & Manager', 'Headquarters & Rooms', 'Final Review'];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="max-w-4xl mx-auto space-y-6"
    >
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate(`/enterprise/${enterprise.id}/branches`)}
          className="inline-flex items-center gap-2 text-xs font-medium text-muted hover:text-ink cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={16} />
          Back to Branches
        </button>
        <CapacityBar used={branches.length} max={enterprise.maxBranches} unit="branches" />
      </div>

      <PageHeader
        kicker={`${primaryBrand?.name || enterprise.displayName} · New Property`}
        title="Create Branch"
        subtitle="Set up a new resort branch, configure room inventory, and review every detail before publishing."
      />

      {remainingCap <= 0 && (
        <ErrorBanner message="You have reached the maximum number of branches included in your current plan. Upgrade your plan before adding another branch." />
      )}

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {stepLabels.map((label, idx) => {
          const num = idx + 1;
          const active = step === num;
          const completed = step > num;
          return (
            <button
              key={label}
              type="button"
              onClick={() => {
                if (num < step || step === 4) {
                  setStep(num);
                  if (step === 4 && num < 4) setReturnToReview(true);
                }
              }}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-accent bg-accent/10 text-ink'
                  : completed
                  ? 'border-line bg-surface text-ink'
                  : 'border-line bg-elevated/50 text-muted'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Step {num}</div>
              <div className="text-xs font-medium mt-0.5 truncate">{label}</div>
            </button>
          );
        })}
      </div>

      {returnToReview && step < 4 && (
        <div className="p-3.5 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-between gap-3 text-xs">
          <span className="text-ink">
            Editing section from <strong>Final Review</strong>. Save your changes to return directly to the summary.
          </span>
          <button
            type="button"
            onClick={handleNext}
            className="px-3 py-1.5 rounded-lg bg-accent text-white font-medium hover:bg-accent-hover cursor-pointer shrink-0"
          >
            Save & Return to Review
          </button>
        </div>
      )}

      {cError && <ErrorBanner message={cError} />}

      <div className="bg-surface border border-line rounded-2xl p-6 sm:p-8 space-y-6">
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Branch Identity & Location</h2>
              <p className="text-xs text-muted mt-0.5">Define the branch name and physical destination.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">Branch name *</label>
                <input
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Haile Resort Gondar"
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2">
                <LocationPickerWithMap
                  showCityCountry
                  label="Physical address *"
                  placeholder="Start typing branch street, lakefront road, or landmark..."
                  value={{
                    address: cAddress,
                    city: cCity,
                    country: cCountry,
                    relativeLocation: cRelativeLoc,
                    latitude: cLat,
                    longitude: cLng,
                  }}
                  onChange={(loc) => {
                    setCAddress(loc.address);
                    if (loc.city !== undefined) setCCity(loc.city);
                    if (loc.country !== undefined) setCCountry(loc.country);
                    setCRelativeLoc(loc.relativeLocation);
                    setCLat(loc.latitude);
                    setCLng(loc.longitude);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Contact & Branch Manager</h2>
              <p className="text-xs text-muted mt-0.5">Provide front-desk contact details and assign a branch leader.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Branch contact email *</label>
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="gondar@haileresort.demo.enterprise.local"
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact phone *</label>
                <input
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">Assign branch manager (optional)</label>
                <select
                  value={cManagerId}
                  onChange={(e) => setCManagerId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                >
                  <option value="">Assign later</option>
                  {administrators.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName} ({a.email})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Headquarters & Room Inventory</h2>
              <p className="text-xs text-muted mt-0.5">Choose branch designation, total room count, and hospitality amenities.</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-2">Headquarters designation</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCIsHq(false)}
                  className={`p-4 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                    !cIsHq ? 'border-accent bg-accent/10 text-ink' : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <div className="font-semibold text-sm">Standard branch</div>
                  <div className="mt-1">Keep {currentHq?.name || 'current HQ'} as Headquarters</div>
                </button>
                <button
                  type="button"
                  onClick={() => setCIsHq(true)}
                  className={`p-4 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
                    cIsHq ? 'border-accent bg-accent/10 text-ink' : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <div className="font-semibold text-sm">Set as Headquarters</div>
                  <div className="mt-1">Transfers HQ status from {currentHq?.city || 'current HQ'}</div>
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Room inventory count</label>
              <input
                type="number"
                min={10}
                max={500}
                value={cRooms}
                onChange={(e) => setCRooms(Number(e.target.value))}
                className="w-40 h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-2">Branch Facility Brands Switch</label>
              <button
                type="button"
                role="switch"
                aria-checked={cAllowBrandCreation}
                onClick={() => setCAllowBrandCreation((v) => !v)}
                className={`w-full p-4 rounded-xl border text-left flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  cAllowBrandCreation ? 'border-accent bg-accent/10' : 'border-line bg-elevated'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink">
                    Allow Branch Manager to Add Brands Inside Facility
                  </div>
                  <p className="text-xs text-muted mt-1 leading-relaxed">
                    When turned ON, the branch manager can create and manage independent or sub-brands inside this branch location. When OFF, brand creation is restricted to Headquarters.
                  </p>
                </div>
                <span
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                    cAllowBrandCreation ? 'bg-accent justify-end' : 'bg-line justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-2">Enabled Hospitality Services</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {AVAILABLE_RESORT_SERVICES.map((svc) => {
                  const checked = cServices.includes(svc);
                  return (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => toggleService(svc)}
                      className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2 cursor-pointer transition-colors ${
                        checked ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-elevated text-muted'
                      }`}
                    >
                      <SolarIcon name={checked ? 'check-circle' : 'add-circle'} active={checked} size={15} className={checked ? 'text-accent' : ''} />
                      <span className="truncate">{svc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Final Review</h2>
              <p className="text-xs text-muted mt-0.5">Verify every section below. Use any Edit button to update details before creating the branch.</p>
            </div>

            {/* Editable Section 1 */}
            <div className="p-5 rounded-xl bg-elevated border border-line space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2.5">
                <h3 className="text-sm font-semibold text-ink">1. Identity & Location</h3>
                <button
                  type="button"
                  onClick={() => jumpToEdit(1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  <SolarIcon name="pen-new-square" size={14} />
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted block">Branch Name</span>
                  <span className="font-semibold text-ink">{cName}</span>
                </div>
                <div>
                  <span className="text-muted block">City</span>
                  <span className="font-medium text-ink">{cCity}, Ethiopia</span>
                </div>
                <div>
                  <span className="text-muted block">Address</span>
                  <span className="font-medium text-ink">{cAddress}</span>
                </div>
              </div>
            </div>

            {/* Editable Section 2 */}
            <div className="p-5 rounded-xl bg-elevated border border-line space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2.5">
                <h3 className="text-sm font-semibold text-ink">2. Contact & Branch Manager</h3>
                <button
                  type="button"
                  onClick={() => jumpToEdit(2)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  <SolarIcon name="pen-new-square" size={14} />
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted block">Contact Email</span>
                  <span className="font-medium text-ink">{cEmail}</span>
                </div>
                <div>
                  <span className="text-muted block">Phone</span>
                  <span className="font-medium text-ink">{cPhone}</span>
                </div>
                <div>
                  <span className="text-muted block">Assigned Manager</span>
                  <span className="font-semibold text-ink">{selectedManager ? selectedManager.fullName : 'Assign later'}</span>
                </div>
              </div>
            </div>

            {/* Editable Section 3 */}
            <div className="p-5 rounded-xl bg-elevated border border-line space-y-3">
              <div className="flex items-center justify-between border-b border-line pb-2.5">
                <h3 className="text-sm font-semibold text-ink">3. Headquarters & Room Inventory</h3>
                <button
                  type="button"
                  onClick={() => jumpToEdit(3)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  <SolarIcon name="pen-new-square" size={14} />
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted block">Designation</span>
                  <span className="font-semibold text-ink">{cIsHq ? 'New Headquarters' : 'Standard Branch'}</span>
                </div>
                <div>
                  <span className="text-muted block">Room Inventory</span>
                  <span className="font-semibold text-ink tabular-nums">{cRooms} rooms</span>
                </div>
                <div>
                  <span className="text-muted block">Facility Brand Creation</span>
                  <span className={`font-semibold ${cAllowBrandCreation ? 'text-success' : 'text-muted'}`}>
                    {cAllowBrandCreation ? 'Enabled (Branch Manager can add brands)' : 'Disabled (Headquarters only)'}
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Services</span>
                  <span className="font-medium text-ink">{cServices.join(', ')}</span>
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
                setStep((s) => s - 1);
              } else {
                navigate(`/enterprise/${enterprise.id}/branches`);
              }
            }}
            className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
          >
            {step === 1 ? 'Cancel' : 'Previous'}
          </button>

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {returnToReview ? 'Save & Return to Review' : 'Continue'}
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || remainingCap <= 0}
              onClick={handleCreateBranch}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              <SolarIcon name="check-circle" active size={16} />
              {submitting ? 'Creating branch...' : 'Confirm & Create Branch'}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

// ============================================================
// HAILE RESORT MAIN WORKSPACE
// ============================================================

export const HaileResortFeature: React.FC<{
  enterpriseId: string;
  section: 'dashboard' | 'brand-overview' | 'brand-profile' | 'branches' | 'headquarters' | 'services' | 'reports';
}> = ({ enterpriseId, section }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [data, setData] = useState<HailePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Transfer HQ Modal & Assign Manager Modal
  const [hqTarget, setHqTarget] = useState<Branch | null>(null);
  const [hqBusy, setHqBusy] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null);

  // Brand Profile Editor
  const [bpName, setBpName] = useState('');
  const [bpDesc, setBpDesc] = useState('');
  const [bpWeb, setBpWeb] = useState('');
  const [bpEmail, setBpEmail] = useState('');
  const [bpPhone, setBpPhone] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<HailePayload>(`/enterprises/${enterpriseId}`);
      setData(res);
      const primaryBrand = res.brands[0];
      if (primaryBrand) {
        setBpName(primaryBrand.name);
        setBpDesc(primaryBrand.description);
        setBpWeb(primaryBrand.website);
        setBpEmail(primaryBrand.contactEmail);
        setBpPhone(primaryBrand.contactPhone);
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load enterprise workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [enterpriseId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Workspace unavailable.'} onRetry={load} />;

  const { enterprise, brands, branches, administrators, activities } = data;
  const primaryBrand = brands[0];
  const currentHq = branches.find((b) => b.isHeadquarters);
  const remainingCap = Math.max(0, enterprise.maxBranches - branches.length);
  const pendingInvites = administrators.filter((a) => a.invitationStatus === 'pending').length;
  const totalRevenue = branches.reduce((s, b) => s + b.monthlyRevenue, 0);
  const avgOccupancy = branches.length
    ? Math.round(branches.reduce((s, b) => s + b.occupancyRate, 0) / branches.length)
    : 0;

  const handleTransferHq = async () => {
    if (!hqTarget) return;
    setHqBusy(true);
    try {
      const res = await apiRequest<{ previousHeadquarters: string | null }>(
        `/branches/${hqTarget.id}/set-headquarters`,
        { method: 'POST' }
      );
      pushToast(
        'success',
        `${hqTarget.name} designated Headquarters`,
        res.previousHeadquarters ? `${res.previousHeadquarters} is now a standard branch.` : undefined
      );
      setHqTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Headquarters transfer failed', err.message);
    } finally {
      setHqBusy(false);
    }
  };

  const handleToggleBranchStatus = async (b: Branch) => {
    const next = b.status === 'suspended' ? 'active' : 'suspended';
    try {
      await apiRequest(`/branches/${b.id}`, { method: 'PATCH', body: { status: next } });
      pushToast('success', `${b.name} marked ${next}`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Action blocked', err.message);
    }
  };

  const handleSaveBrandProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryBrand) return;
    try {
      await apiRequest(`/brands/${primaryBrand.id}`, {
        method: 'PATCH',
        body: {
          name: bpName,
          description: bpDesc,
          website: bpWeb,
          contactEmail: bpEmail,
          contactPhone: bpPhone,
        },
      });
      pushToast('success', 'Primary brand profile updated');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Update failed', err.message);
    }
  };

  const chartData = branches.map((b) => ({
    name: b.city,
    revenue: Math.round(b.monthlyRevenue / 1000),
    occupancy: b.occupancyRate,
    rooms: b.roomCount,
  }));

  const sixMonthRevenueTrend = [
    { month: 'Jun', revenueK: Math.round((totalRevenue * 0.78) / 1000), occupancy: Math.max(45, avgOccupancy - 9) },
    { month: 'Jul', revenueK: Math.round((totalRevenue * 0.84) / 1000), occupancy: Math.max(50, avgOccupancy - 5) },
    { month: 'Aug', revenueK: Math.round((totalRevenue * 0.91) / 1000), occupancy: Math.max(52, avgOccupancy - 3) },
    { month: 'Sep', revenueK: Math.round((totalRevenue * 0.88) / 1000), occupancy: Math.max(55, avgOccupancy - 4) },
    { month: 'Oct', revenueK: Math.round((totalRevenue * 0.96) / 1000), occupancy: Math.min(98, avgOccupancy - 1) },
    { month: 'Nov', revenueK: Math.round(totalRevenue / 1000), occupancy: avgOccupancy },
  ];

  return (
    <div className="space-y-8">
      {section === 'dashboard' && (
        <>
          <PageHeader
            kicker={`Single Enterprise · ${enterprise.code}`}
            title={enterprise.displayName}
            subtitle="Manage your locations and operations."
            action={
              <button
                type="button"
                disabled={remainingCap <= 0}
                title={remainingCap <= 0 ? 'Maximum branch capacity reached' : undefined}
                onClick={() => navigate(`/enterprise/${enterprise.id}/branches/new`)}
                className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
              >
                <SolarIcon name="add-circle" active size={18} />
                Create branch
              </button>
            }
          />

          {/* Hero Banner + 4 Location Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7">
              <EditorialCover
                src={primaryBrand?.coverImage}
                alt={primaryBrand?.name || enterprise.displayName}
                fallbackTitle={primaryBrand?.name || enterprise.displayName}
                className="h-60 lg:h-full min-h-[220px]"
              />
            </div>
            <div className="lg:col-span-5 grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => navigate(`/enterprise/${enterprise.id}/branches`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Active branches</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{branches.length}</div>
                <div className="text-xs text-muted mt-1">Under {primaryBrand?.name}</div>
              </button>
              <div className="p-5 rounded-2xl bg-surface border border-line">
                <div className="text-xs text-muted">Capacity remaining</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-ink">{remainingCap}</div>
                <div className="text-xs text-muted mt-1">
                  {branches.length} of {enterprise.maxBranches} used
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/enterprise/${enterprise.id}/administrators`)}
                className="text-left p-5 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Pending invitations</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-warning">{pendingInvites}</div>
                <div className="text-xs text-muted mt-1">Branch managers</div>
              </button>
              <div className="p-5 rounded-2xl bg-surface border border-line">
                <div className="text-xs text-muted">Average occupancy</div>
                <div className="mt-2 text-3xl font-semibold tabular-nums text-success">{avgOccupancy}%</div>
                <div className="text-xs text-muted mt-1">HQ: {currentHq?.city || 'Not set'}</div>
              </div>
            </div>
          </div>

          {/* Performance Chart + Location Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6">
              <div className="mb-4">
                <h2 className="font-editorial text-2xl text-ink">Branch revenue comparison</h2>
                <p className="text-xs text-muted mt-0.5">Monthly hospitality revenue by location ($ thousands USD).</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 12, fill: 'var(--text-primary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val: any) => [`$${val}k USD`, 'Monthly Revenue']}
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" fill="var(--accent-primary)" radius={[0, 6, 6, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Location overview</h2>
                  <p className="text-xs text-muted mt-0.5">Click any location row to open its branch dossier.</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/enterprise/${enterprise.id}/branches`)}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  Manage branches
                </button>
              </div>
              <div className="divide-y divide-line">
                {branches.map((b) => (
                  <div
                    key={b.id}
                    onClick={() => navigate(`/enterprise/${enterprise.id}/branches/${b.id}`)}
                    className="py-3 px-2 -mx-2 rounded-xl hover:bg-elevated/60 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink truncate">{b.name}</span>
                        {b.isHeadquarters && (
                          <span className="text-[11px] font-semibold text-accent shrink-0">Headquarters</span>
                        )}
                      </div>
                      <div className="text-xs text-muted mt-0.5">
                        {b.city} · {b.roomCount} rooms · {b.occupancyRate}% occupancy
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold tabular-nums text-ink">{formatCurrency(b.monthlyRevenue)}</div>
                      <StatusIndicator status={b.status} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {(section === 'branches' || section === 'brand-overview') && (
        <>
          <PageHeader
            kicker={`${primaryBrand?.name || enterprise.displayName} Primary Brand`}
            title="Branches"
            subtitle="Click any branch row to inspect property details, staff, and services."
            action={
              <div className="flex items-center gap-3">
                <div className="hidden sm:block w-36">
                  <CapacityBar used={branches.length} max={enterprise.maxBranches} unit="branches" />
                </div>
                <button
                  type="button"
                  disabled={remainingCap <= 0}
                  title={remainingCap <= 0 ? 'Maximum branch capacity reached' : undefined}
                  onClick={() => navigate(`/enterprise/${enterprise.id}/branches/new`)}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
                >
                  <SolarIcon name="add-circle" active size={16} />
                  Create branch
                </button>
              </div>
            }
          />

          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-6">Branch</th>
                    <th className="py-3.5 px-4">Location</th>
                    <th className="py-3.5 px-4">Headquarters</th>
                    <th className="py-3.5 px-4">Branch Manager</th>
                    <th className="py-3.5 px-4">Operational Status</th>
                    <th className="py-3.5 px-4">Last Updated</th>
                    <th className="py-3.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {branches.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => navigate(`/enterprise/${enterprise.id}/branches/${b.id}`)}
                      className="hover:bg-elevated/60 cursor-pointer"
                    >
                      <td className="py-3.5 px-6 font-semibold text-ink">
                        <div>{b.name}</div>
                        {b.allowBrandCreation && (
                          <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-accent/10 text-accent text-[10px] font-medium">
                            <SolarIcon name="layers" size={11} />
                            Facility brands enabled{b.facilityBrandsCount ? ` (${b.facilityBrandsCount})` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">{b.city}, {b.country}</td>
                      <td className="py-3.5 px-4 text-xs">
                        {b.isHeadquarters ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-accent">
                            <SolarIcon name="crown" active size={15} />
                            Headquarters
                          </span>
                        ) : (
                          <span className="text-muted">Standard branch</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">
                        {b.managerName ? (
                          b.managerName
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssignTarget({
                                role: 'branch_manager',
                                scopeType: 'branch',
                                scopeId: b.id,
                                scopeName: b.name,
                                subtitle: `Assign a Branch Manager with temporary password for ${b.name}.`,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-warning/10 text-warning font-medium hover:bg-warning/20 cursor-pointer"
                          >
                            Assign Manager
                          </button>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={b.status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateShort(b.updatedAt)}</td>
                      <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                        <ActionMenu
                          ariaLabel={`Actions for ${b.name}`}
                          items={[
                            {
                              label: 'Open branch details page',
                              icon: 'eye',
                              onClick: () => navigate(`/enterprise/${enterprise.id}/branches/${b.id}`),
                            },
                            {
                              label: b.managerName ? 'Reassign branch manager' : 'Assign branch manager',
                              icon: 'user-plus-rounded',
                              onClick: () =>
                                setAssignTarget({
                                  role: 'branch_manager',
                                  scopeType: 'branch',
                                  scopeId: b.id,
                                  scopeName: b.name,
                                }),
                            },
                            ...(!b.isHeadquarters
                              ? [
                                  {
                                    label: 'Transfer headquarters here',
                                    icon: 'crown',
                                    disabled: b.status !== 'active',
                                    disabledReason: 'Only active branches can become Headquarters',
                                    onClick: () => setHqTarget(b),
                                  },
                                ]
                              : []),
                            {
                              label: b.status === 'suspended' ? 'Restore branch' : 'Suspend branch',
                              icon: 'forbidden-circle',
                              destructive: b.status !== 'suspended',
                              disabled: b.isHeadquarters,
                              disabledReason: 'Transfer Headquarters before suspending this branch',
                              dividerBefore: true,
                              onClick: () => handleToggleBranchStatus(b),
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
        </>
      )}

      {section === 'headquarters' && (
        <>
          <PageHeader
            kicker={primaryBrand?.name}
            title="Headquarters Governance"
            subtitle="Only one active branch may hold Headquarters status per primary brand at any time."
          />
          {currentHq && (
            <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent mb-1">
                    <SolarIcon name="crown" active size={15} />
                    Active Headquarters
                  </span>
                  <h2 className="font-editorial text-3xl text-ink">{currentHq.name}</h2>
                  <p className="text-sm text-muted mt-1">{currentHq.address}, {currentHq.city}</p>
                </div>
                <StatusIndicator status={currentHq.status} />
              </div>
              <div className="pt-4 border-t border-line grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-muted">General Manager</span>
                  <div className="font-medium text-ink mt-1">{currentHq.managerName || 'Unassigned'}</div>
                </div>
                <div>
                  <span className="text-muted">Contact</span>
                  <div className="font-medium text-ink mt-1">{currentHq.contactEmail}</div>
                </div>
                <div>
                  <span className="text-muted">Inventory</span>
                  <div className="font-medium text-ink mt-1 tabular-nums">{currentHq.roomCount} rooms · {currentHq.occupancyRate}% occupancy</div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
            <h3 className="font-editorial text-2xl text-ink">Eligible branches for headquarters transfer</h3>
            <div className="divide-y divide-line">
              {branches
                .filter((b) => !b.isHeadquarters)
                .map((b) => (
                  <div key={b.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-ink">{b.name}</div>
                      <div className="text-xs text-muted">{b.city} · Manager: {b.managerName || 'Unassigned'}</div>
                    </div>
                    <button
                      type="button"
                      disabled={b.status !== 'active'}
                      onClick={() => setHqTarget(b)}
                      className="px-4 py-2 rounded-xl border border-line bg-elevated hover:border-accent text-xs font-medium text-ink disabled:opacity-40 cursor-pointer"
                    >
                      Transfer headquarters
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </>
      )}

      {section === 'brand-profile' && primaryBrand && (
        <>
          <PageHeader
            kicker="Primary Brand"
            title={`${primaryBrand?.name || enterprise.displayName} Brand Profile`}
            subtitle="Edit primary brand identity shared across all physical branches."
          />
          <form onSubmit={handleSaveBrandProfile} className="max-w-2xl bg-surface border border-line rounded-2xl p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Primary brand name</label>
                <input
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Website</label>
                <input
                  value={bpWeb}
                  onChange={(e) => setBpWeb(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact email</label>
                <input
                  type="email"
                  value={bpEmail}
                  onChange={(e) => setBpEmail(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact phone</label>
                <input
                  value={bpPhone}
                  onChange={(e) => setBpPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Description</label>
              <textarea
                rows={3}
                value={bpDesc}
                onChange={(e) => setBpDesc(e.target.value)}
                className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="h-10 px-5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                Save changes
              </button>
            </div>
          </form>
        </>
      )}

      {section === 'services' && (
        <>
          <PageHeader
            kicker="Hotels & Resorts Operational Suite"
            title="Hospitality Services"
            subtitle={`Active service modules configured across ${primaryBrand?.name || enterprise.displayName} locations.`}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {branches.map((b) => (
              <div
                key={b.id}
                onClick={() => navigate(`/enterprise/${enterprise.id}/branches/${b.id}`)}
                className="p-6 rounded-2xl bg-surface border border-line hover:border-accent/50 transition-colors space-y-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-editorial text-2xl text-ink">{b.name}</h3>
                  <span className="text-xs text-muted tabular-nums">{b.roomCount} rooms</span>
                </div>
                <p className="text-xs text-muted">{b.enabledServices.join(' · ')}</p>
              </div>
            ))}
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
            kicker={enterprise.displayName}
            title="Branch Performance Reports"
            subtitle="Interactive revenue, occupancy, and room capacity analytics across all resort branches."
            action={
              <button
                type="button"
                onClick={async () => {
                  await downloadCsvExport(
                    `scope=branches&enterpriseId=${enterprise.id}`,
                    `${enterprise.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-branches.csv`
                  );
                  pushToast('success', 'Branch performance CSV exported');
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
              <div className="text-xs text-muted">Total Room Inventory</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-2">
                {branches.reduce((s, b) => s + b.roomCount, 0)}
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Consolidated Monthly Revenue</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-2">
                {formatCurrency(totalRevenue)}
              </div>
            </div>
            <div className="p-6 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Branch Capacity Usage</div>
              <div className="mt-3">
                <CapacityBar used={branches.length} max={enterprise.maxBranches} unit="branches" />
              </div>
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
                <h2 className="font-editorial text-2xl text-ink">Revenue ($k) & Occupancy (%) by Branch</h2>
                <p className="text-xs text-muted mt-0.5">
                  Side-by-side comparison across {primaryBrand?.name || enterprise.displayName} properties.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="revenue" name="Monthly Revenue ($k)" fill="var(--accent-primary)" radius={[6, 6, 0, 0]} barSize={24} />
                    <Bar dataKey="occupancy" name="Occupancy (%)" fill="#1F7A52" radius={[6, 6, 0, 0]} barSize={24} />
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
                <h2 className="font-editorial text-2xl text-ink">6-Month Consolidated Revenue Trend</h2>
                <p className="text-xs text-muted mt-0.5">Resort group revenue momentum ($ thousands USD).</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sixMonthRevenueTrend} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <defs>
                      <linearGradient id="haileRevGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        name === 'revenueK' ? `$${val}k USD` : `${val}%`,
                        name === 'revenueK' ? 'Monthly Revenue' : 'Avg Occupancy',
                      ]}
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenueK"
                      name="revenueK"
                      stroke="var(--accent-primary)"
                      strokeWidth={2.5}
                      fill="url(#haileRevGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </motion.section>
          </div>
        </motion.div>
      )}

      {/* Transfer Headquarters Confirmation Modal */}
      <Modal
        open={Boolean(hqTarget)}
        onClose={() => setHqTarget(null)}
        title="Transfer headquarters designation"
        description={`Designating ${hqTarget?.name} as the new Headquarters will convert ${currentHq?.name || 'the current headquarters'} into a standard branch immediately.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setHqTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={hqBusy}
              onClick={handleTransferHq}
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {hqBusy ? 'Transferring...' : 'Transfer headquarters'}
            </button>
          </>
        }
      >
        <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-muted">Previous Headquarters</span>
            <span className="font-medium text-ink">{currentHq?.name || 'None'} → Standard branch</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">New Headquarters</span>
            <span className="font-semibold text-accent">{hqTarget?.name}</span>
          </div>
        </div>
      </Modal>

      <AssignManagerModal
        target={assignTarget}
        existingAdmins={administrators}
        onClose={() => setAssignTarget(null)}
      />
    </div>
  );
};

// ============================================================
// DEDICATED FULL-PAGE BRANCH DETAILS VIEW (/enterprise/:id/branches/:branchId)
// ============================================================

export const BranchDetailPage: React.FC<{ enterpriseId: string; branchId: string }> = ({
  enterpriseId,
  branchId,
}) => {
  const { user, navigate, dataVersion, pushToast, bumpDataVersion, switchActiveAssignment, refreshUser } = useApp();
  const [data, setData] = useState<HailePayload | null>(null);
  const [branchBrands, setBranchBrands] = useState<Brand[]>([]);
  const [allowBrandCreation, setAllowBrandCreation] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'profile' | 'brands' | 'staff' | 'services' | 'activity'>('overview');
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingBrandSwitch, setTogglingBrandSwitch] = useState(false);

  // Add Facility Brand modal state
  const [addBrandOpen, setAddBrandOpen] = useState(false);
  const [fbName, setFbName] = useState('');
  const [fbCategory, setFbCategory] = useState('Spa & Wellness');
  const [fbDescription, setFbDescription] = useState('');
  const [fbEmail, setFbEmail] = useState('');
  const [fbPhone, setFbPhone] = useState('');
  const [fbWebsite, setFbWebsite] = useState('');
  const [creatingBrand, setCreatingBrand] = useState(false);

  // Editable profile state
  const [bName, setBName] = useState('');
  const [bCity, setBCity] = useState('');
  const [bCountry, setBCountry] = useState('Ethiopia');
  const [bAddress, setBAddress] = useState('');
  const [bRelLoc, setBRelLoc] = useState('');
  const [bLat, setBLat] = useState<number | null>(null);
  const [bLng, setBLng] = useState<number | null>(null);
  const [bEmail, setBEmail] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bRooms, setBRooms] = useState(80);
  const [bServices, setBServices] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, bbRes] = await Promise.all([
        apiRequest<HailePayload>(`/enterprises/${enterpriseId}`),
        apiRequest<{ allowBrandCreation: boolean; brands: Brand[] }>(`/branches/${branchId}/brands`).catch(() => ({
          allowBrandCreation: false,
          brands: [],
        })),
      ]);
      setData(res);
      setBranchBrands(bbRes.brands || []);
      const found = res.branches.find((br) => br.id === branchId);
      if (found) {
        setAllowBrandCreation(Boolean(found.allowBrandCreation ?? bbRes.allowBrandCreation));
        setBName(found.name);
        setBCity(found.city);
        setBCountry(found.country);
        setBAddress(found.address);
        setBRelLoc(found.relativeLocation || '');
        setBLat(found.latitude ?? null);
        setBLng(found.longitude ?? null);
        setBEmail(found.contactEmail);
        setBPhone(found.contactPhone);
        setBRooms(found.roomCount);
        setBServices(found.enabledServices);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load branch details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [enterpriseId, branchId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Unable to load branch.'} onRetry={load} />;

  const branch = data.branches.find((br) => br.id === branchId);
  if (!branch) {
    return (
      <div className="space-y-4">
        <ErrorBanner message="Branch not found in this enterprise." />
        <button
          type="button"
          onClick={() => navigate(`/enterprise/${enterpriseId}/branches`)}
          className="text-xs font-medium text-accent hover:underline cursor-pointer"
        >
          ← Back to Branches
        </button>
      </div>
    );
  }

  const handleSaveBranch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await apiRequest(`/branches/${branch.id}`, {
        method: 'PATCH',
        body: {
          name: bName.trim(),
          city: bCity.trim(),
          country: bCountry.trim(),
          address: bAddress.trim(),
          relativeLocation: bRelLoc.trim(),
          latitude: bLat,
          longitude: bLng,
          contactEmail: bEmail.trim(),
          contactPhone: bPhone.trim(),
          roomCount: bRooms,
          enabledServices: bServices,
        },
      });
      pushToast('success', `${bName} updated`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Failed to update branch', err?.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSetHq = async () => {
    try {
      await apiRequest(`/branches/${branch.id}/set-headquarters`, { method: 'POST' });
      pushToast('success', `${branch.name} is now Headquarters`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Transfer failed', err?.message);
    }
  };

  const handleToggleStatus = async () => {
    const next = branch.status === 'suspended' ? 'active' : 'suspended';
    try {
      await apiRequest(`/branches/${branch.id}`, { method: 'PATCH', body: { status: next } });
      pushToast('success', `${branch.name} marked ${next}`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Action blocked', err?.message);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate(`/enterprise/${enterpriseId}/branches`)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={15} />
          Back to Branches
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {data.branches.length > 1 && (
            <select
              aria-label="Switch branch operation"
              value={branch.id}
              onChange={(e) => {
                const targetBranchId = e.target.value;
                const matchingAsg = user?.assignments.find(
                  (a) => a.scopeType === 'branch' && a.branchId === targetBranchId
                );
                if (matchingAsg) {
                  switchActiveAssignment({ assignmentId: matchingAsg.id });
                } else {
                  navigate(`/enterprise/${enterpriseId}/branches/${targetBranchId}`);
                }
              }}
              className="h-9 px-3 rounded-xl border border-line bg-surface text-xs font-medium text-ink focus:outline-none focus:border-accent"
            >
              {data.branches.map((br) => (
                <option key={br.id} value={br.id}>
                  Switch Branch: {br.name} ({br.city})
                </option>
              ))}
            </select>
          )}
          {!branch.isHeadquarters && branch.status === 'active' && (
            <button
              type="button"
              onClick={handleSetHq}
              className="px-3.5 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer inline-flex items-center gap-1.5"
            >
              <SolarIcon name="crown" size={14} className="text-accent" />
              Designate Headquarters
            </button>
          )}
          {!branch.isHeadquarters && (
            <button
              type="button"
              onClick={handleToggleStatus}
              className="px-3.5 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:border-danger cursor-pointer"
            >
              {branch.status === 'suspended' ? 'Restore Branch' : 'Suspend Branch'}
            </button>
          )}
        </div>
      </div>

      {/* Header Card */}
      <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 text-xs text-muted mb-1">
              <span>{data.enterprise.displayName}</span>
              <span>·</span>
              <span>
                {branch.city}, {branch.country}
              </span>
              {branch.isHeadquarters && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-accent font-semibold">
                    <SolarIcon name="crown" active size={14} />
                    Headquarters
                  </span>
                </>
              )}
            </div>
            <h1 className="font-editorial text-4xl text-ink">{branch.name}</h1>
            <p className="text-xs text-muted mt-1">
              {branch.address}
              {branch.relativeLocation ? ` · ${branch.relativeLocation}` : ''}
            </p>
          </div>
          <StatusIndicator status={branch.status} />
        </div>

        <div className="pt-4 border-t border-line flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'profile', label: 'Profile & Map Location' },
              { id: 'brands', label: `Facility Brands (${branchBrands.length})` },
              { id: 'staff', label: 'Branch Manager' },
              { id: 'services', label: 'Services & Amenities' },
              { id: 'activity', label: 'Activity' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === t.id ? 'bg-elevated text-ink font-semibold' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Room Inventory</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-1">{branch.roomCount}</div>
            </div>
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Occupancy Rate</div>
              <div className="text-3xl font-semibold tabular-nums text-success mt-1">{branch.occupancyRate}%</div>
            </div>
            <div className="p-5 rounded-2xl bg-surface border border-line">
              <div className="text-xs text-muted">Monthly Revenue</div>
              <div className="text-3xl font-semibold tabular-nums text-ink mt-1">
                {formatCurrency(branch.monthlyRevenue)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-surface border border-line rounded-2xl p-6 space-y-3 text-xs">
              <h2 className="font-editorial text-2xl text-ink">Branch Summary</h2>
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted">Address</span>
                <span className="font-medium text-ink">{branch.address}</span>
              </div>
              {branch.relativeLocation && (
                <div className="flex justify-between py-2 border-b border-line gap-4">
                  <span className="text-muted shrink-0">Relative Location</span>
                  <span className="font-medium text-ink text-right">{branch.relativeLocation}</span>
                </div>
              )}
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted">Contact Email</span>
                <span className="font-medium text-ink">{branch.contactEmail}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted">Contact Phone</span>
                <span className="font-medium text-ink">{branch.contactPhone}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-muted">Branch Manager</span>
                <span className="font-semibold text-ink">{branch.managerName || 'Unassigned'}</span>
              </div>
            </div>

            <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
              <h2 className="font-editorial text-2xl text-ink">Active Hospitality Services</h2>
              <div className="flex flex-wrap gap-2">
                {branch.enabledServices.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-elevated border border-line text-xs font-medium text-ink"
                  >
                    <SolarIcon name="check-circle" active size={14} className="text-success" />
                    {s}
                  </span>
                ))}
              </div>
            </div>

            {/* Headquarters Switch: Allow Branch Manager to Add Facility Brands */}
            <div className="bg-surface border border-line rounded-2xl p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Facility Brand Creation Switch</h2>
                  <p className="text-xs text-muted mt-0.5">
                    {user?.assignments.some(
                      (a) =>
                        a.role === 'super_admin' ||
                        (a.role === 'enterprise_head_office_admin' && a.enterpriseId === enterpriseId)
                    )
                      ? 'Headquarters control: toggle whether the Branch Manager can create brands inside this branch.'
                      : 'Controlled by Headquarters administrator.'}
                  </p>
                </div>
                {user?.assignments.some(
                  (a) =>
                    a.role === 'super_admin' ||
                    (a.role === 'enterprise_head_office_admin' && a.enterpriseId === enterpriseId)
                ) ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={allowBrandCreation}
                    disabled={togglingBrandSwitch}
                    onClick={async () => {
                      const next = !allowBrandCreation;
                      setTogglingBrandSwitch(true);
                      try {
                        await apiRequest(`/branches/${branch.id}`, {
                          method: 'PATCH',
                          body: { allowBrandCreation: next },
                        });
                        setAllowBrandCreation(next);
                        pushToast(
                          'success',
                          next ? 'Facility brands enabled' : 'Facility brands disabled',
                          next
                            ? `${branch.name} manager can now add brands inside the facility.`
                            : `Disabled facility brand creation for ${branch.name}.`
                        );
                        bumpDataVersion();
                      } catch (err: any) {
                        pushToast('error', 'Unable to update switch', err?.message);
                      } finally {
                        setTogglingBrandSwitch(false);
                      }
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center cursor-pointer disabled:opacity-50 ${
                      allowBrandCreation ? 'bg-accent justify-end' : 'bg-line justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                  </button>
                ) : (
                  <StatusIndicator status={allowBrandCreation ? 'active' : 'inactive'} label={allowBrandCreation ? 'Enabled' : 'Disabled'} />
                )}
              </div>
              {allowBrandCreation && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setTab('brands')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
                  >
                    Manage or add brands inside this branch ({branchBrands.length}) →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'brands' && (
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-line">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Brands Inside {branch.name}</h2>
              <p className="text-xs text-muted mt-0.5">
                Facility brands operating inside this branch location.
              </p>
            </div>
            {(allowBrandCreation ||
              user?.assignments.some(
                (a) =>
                  a.role === 'super_admin' ||
                  (a.role === 'enterprise_head_office_admin' && a.enterpriseId === enterpriseId)
              )) && (
              <button
                type="button"
                onClick={() => {
                  setFbName('');
                  setFbCategory('Spa & Wellness');
                  setFbDescription('');
                  setFbEmail(branch.contactEmail);
                  setFbPhone(branch.contactPhone);
                  setFbWebsite('');
                  setAddBrandOpen(true);
                }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                <SolarIcon name="add-circle" active size={16} />
                Add Brand Inside Facility
              </button>
            )}
          </div>

          {!allowBrandCreation &&
            !user?.assignments.some(
              (a) =>
                a.role === 'super_admin' ||
                (a.role === 'enterprise_head_office_admin' && a.enterpriseId === enterpriseId)
            ) && (
              <div className="p-4 rounded-xl bg-elevated border border-line flex items-center gap-3 text-xs text-muted">
                <SolarIcon name="lock-keyhole" size={16} className="shrink-0" />
                <span>
                  Adding new brands inside this branch is currently switched OFF by Headquarters. Ask a Head Office Admin to enable the Facility Brand Creation switch on this branch.
                </span>
              </div>
            )}

          {branchBrands.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">
              No brands have been added inside {branch.name} yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {branchBrands.map((fb) => (
                <div
                  key={fb.id}
                  className="p-4 rounded-2xl bg-elevated border border-line flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-ink">{fb.name}</div>
                        <div className="text-xs text-muted mt-0.5">{fb.category}</div>
                      </div>
                      <StatusIndicator status={fb.status} />
                    </div>
                    {fb.description && (
                      <p className="text-xs text-muted mt-2 leading-relaxed">{fb.description}</p>
                    )}
                    <div className="text-[11px] text-muted mt-2">
                      Manager: <span className="text-ink font-medium">{fb.assignedAdminName || 'Unassigned'}</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-line flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/brand/${fb.id}/dashboard`)}
                      className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                    >
                      Open Brand
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          fb.hasPublicListing
                            ? `/brand/${fb.id}/public-listing`
                            : `/brand/${fb.id}/public-listing/new`
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer"
                    >
                      Public Listing
                    </button>
                    {!fb.assignedAdminId && (
                      <button
                        type="button"
                        onClick={() =>
                          setAssignTarget({
                            role: 'brand_admin',
                            scopeType: 'brand',
                            scopeId: fb.id,
                            scopeName: fb.name,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-warning/10 text-warning text-xs font-medium hover:bg-warning/20 cursor-pointer"
                      >
                        Assign Brand Admin
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSaveBranch} className="bg-surface border border-line rounded-2xl p-6 space-y-4">
          <h2 className="font-editorial text-2xl text-ink">Edit Branch Profile & Location</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Branch Name</label>
              <input
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Room Count</label>
              <input
                type="number"
                min={1}
                value={bRooms}
                onChange={(e) => setBRooms(Number(e.target.value))}
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Contact Email</label>
              <input
                type="email"
                value={bEmail}
                onChange={(e) => setBEmail(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Contact Phone</label>
              <input
                value={bPhone}
                onChange={(e) => setBPhone(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-line">
              <LocationPickerWithMap
                showCityCountry
                label="Physical Address *"
                value={{
                  address: bAddress,
                  city: bCity,
                  country: bCountry,
                  relativeLocation: bRelLoc,
                  latitude: bLat,
                  longitude: bLng,
                }}
                onChange={(loc) => {
                  setBAddress(loc.address);
                  if (loc.city !== undefined) setBCity(loc.city);
                  if (loc.country !== undefined) setBCountry(loc.country);
                  setBRelLoc(loc.relativeLocation);
                  setBLat(loc.latitude);
                  setBLng(loc.longitude);
                }}
              />
            </div>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Branch Changes'}
            </button>
          </div>
        </form>
      )}

      {tab === 'staff' && (
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl text-ink">Assigned Branch Manager</h2>
              <p className="text-xs text-muted mt-0.5">
                Assign or update the local branch manager with a one-time temporary password.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setAssignTarget({
                  role: 'branch_manager',
                  scopeType: 'branch',
                  scopeId: branch.id,
                  scopeName: branch.name,
                })
              }
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {branch.managerName ? 'Reassign / Add Manager' : 'Assign Manager + Temp Password'}
            </button>
          </div>
          <div className="p-4 rounded-xl bg-elevated border border-line text-sm">
            {branch.managerName ? (
              <div className="font-semibold text-ink">{branch.managerName}</div>
            ) : (
              <div className="text-warning font-medium">
                No branch manager currently assigned. Click "Assign Manager + Temp Password" above to provision one.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'services' && (
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
          <h2 className="font-editorial text-2xl text-ink">Services & Amenities</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {AVAILABLE_RESORT_SERVICES.map((svc) => {
              const checked = bServices.includes(svc);
              return (
                <button
                  key={svc}
                  type="button"
                  onClick={() =>
                    setBServices((prev) => (prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]))
                  }
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium text-left flex items-center gap-2 cursor-pointer ${
                    checked ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-elevated text-muted'
                  }`}
                >
                  <SolarIcon name={checked ? 'check-circle' : 'add-circle'} active={checked} size={15} className={checked ? 'text-accent' : ''} />
                  <span className="truncate">{svc}</span>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveBranch()}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Services'}
            </button>
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="bg-surface border border-line rounded-2xl p-6 divide-y divide-line text-xs">
          {data.activities.length === 0 ? (
            <p className="py-6 text-center text-muted">No branch activity recorded yet.</p>
          ) : (
            data.activities.map((a) => (
              <div key={a.id} className="py-3 flex justify-between gap-3">
                <div>
                  <div className="font-medium text-ink">{a.activity}</div>
                  <div className="text-muted mt-0.5">{a.actorName}</div>
                </div>
                <span className="text-muted tabular-nums shrink-0">{formatDateShort(a.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      )}

      <AssignManagerModal
        target={assignTarget}
        existingAdmins={data.administrators}
        onClose={() => setAssignTarget(null)}
      />

      {/* Add Brand Inside Facility Modal */}
      <Modal
        open={addBrandOpen}
        onClose={() => setAddBrandOpen(false)}
        title={`Add Brand Inside ${branch.name}`}
        description="Register a brand operating inside this branch facility."
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddBrandOpen(false)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-facility-brand-form"
              disabled={creatingBrand}
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {creatingBrand ? 'Creating brand...' : 'Add Facility Brand'}
            </button>
          </>
        }
      >
        <form
          id="add-facility-brand-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!fbName.trim() || !fbCategory.trim()) return;
            setCreatingBrand(true);
            try {
              await apiRequest(`/branches/${branch.id}/brands`, {
                method: 'POST',
                body: {
                  name: fbName.trim(),
                  category: fbCategory.trim(),
                  description: fbDescription.trim(),
                  contactEmail: fbEmail.trim() || branch.contactEmail,
                  contactPhone: fbPhone.trim() || branch.contactPhone,
                  website: fbWebsite.trim(),
                },
              });
              pushToast('success', `${fbName} added inside ${branch.name}`);
              setAddBrandOpen(false);
              await refreshUser();
              bumpDataVersion();
            } catch (err: any) {
              pushToast('error', 'Failed to create facility brand', err?.message);
            } finally {
              setCreatingBrand(false);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-ink mb-1">Brand Name *</label>
            <input
              required
              value={fbName}
              onChange={(e) => setFbName(e.target.value)}
              placeholder="e.g. Haile Lakefront Spa & Wellness"
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block font-medium text-ink mb-1">Category *</label>
            <input
              required
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value)}
              placeholder="e.g. Spa & Wellness, Specialty Dining, Conference Pavilion"
              className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-ink mb-1">Contact Email</label>
              <input
                type="email"
                value={fbEmail}
                onChange={(e) => setFbEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
              />
            </div>
            <div>
              <label className="block font-medium text-ink mb-1">Contact Phone</label>
              <input
                value={fbPhone}
                onChange={(e) => setFbPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-ink mb-1">Website</label>
            <input
              value={fbWebsite}
              onChange={(e) => setFbWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full h-10 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
            />
          </div>
          <div>
            <label className="block font-medium text-ink mb-1">Description</label>
            <textarea
              rows={3}
              value={fbDescription}
              onChange={(e) => setFbDescription(e.target.value)}
              placeholder="Describe this facility brand and its services..."
              className="w-full p-3 rounded-xl bg-elevated border border-line text-xs text-ink"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
