import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, ApiError, downloadCsvExport } from '../../services/api';
import {
  ActionMenu,
  CapacityBar,
  DocumentDropzone,
  EmptyState,
  ErrorBanner,
  formatBytes,
  formatCurrency,
  formatDateShort,
  formatDateTime,
  Modal,
  PageHeader,
  RoleIconLabel,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import type { DroppedFilePayload } from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import { AssignManagerModal, type AssignTarget } from '../../components/feedback/AssignManagerModal';
import type {
  Brand,
  Branch,
  DocumentRecord,
  Enterprise,
  EnterpriseSubscription,
  IndustryGroup,
  LinkingRequest,
  Listing,
  SubscriptionPlan,
  UserProfile,
} from '../../types/domain';

// ============================================================
// DEDICATED FULL-PAGE: 7-STEP CREATE ENTERPRISE WIZARD
// (Includes Head Office Temp Password, Initial v1 Contract Dropzone & Editable Final Review)
// ============================================================

function generateEnterpriseTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MRD-${seg(4)}-${seg(4)}`;
}

const LEGAL_ENTITY_TYPES = [
  'Private Limited Company (PLC)',
  'Share Company (S.C.)',
  'Holding Group',
  'Public Enterprise / State-Owned',
  'Limited Liability Partnership (LLP)',
  'Sole Proprietorship',
  'Joint Venture',
  'Non-Profit / Foundation',
  'Cooperative / Union',
] as const;

const SOCIAL_PLATFORMS: Array<{
  key: 'linkedin' | 'instagram' | 'facebook' | 'x' | 'tiktok' | 'youtube';
  label: string;
  placeholder: string;
}> = [
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/your-enterprise' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourhandle' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourpage' },
  { key: 'x', label: 'X (Twitter)', placeholder: 'https://x.com/yourhandle' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourhandle' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourchannel' },
];

export const CreateEnterprisePage: React.FC = () => {
  const { navigate, pushToast, bumpDataVersion } = useApp();
  const [step, setStep] = useState(1);
  const [returnToReview, setReturnToReview] = useState(false);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [industries, setIndustries] = useState<IndustryGroup[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idemKey] = useState(() => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Form state
  const [type, setType] = useState<'holding_group' | 'single_enterprise'>('holding_group');
  const [legalEntityType, setLegalEntityType] = useState<string>('Holding Group');
  const [legalName, setLegalName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoFileName, setLogoFileName] = useState<string>('');
  const [logoDragging, setLogoDragging] = useState(false);
  const [showSocialSection, setShowSocialSection] = useState(false);
  const [socialLinks, setSocialLinks] = useState<{
    linkedin: string;
    instagram: string;
    facebook: string;
    x: string;
    tiktok: string;
    youtube: string;
  }>({
    linkedin: '',
    instagram: '',
    facebook: '',
    x: '',
    tiktok: '',
    youtube: '',
  });
  const [country, setCountry] = useState('Ethiopia');
  const [city, setCity] = useState('Addis Ababa');
  const [address, setAddress] = useState('');
  const [relativeLocation, setRelativeLocation] = useState('');
  const [latitude, setLatitude] = useState<number | null>(9.0192);
  const [longitude, setLongitude] = useState<number | null>(38.7618);
  const [website, setWebsite] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('+251 11 550 0000');
  const [description, setDescription] = useState('');
  const [maxBrands, setMaxBrands] = useState(6);
  const [maxBranches, setMaxBranches] = useState(6);
  const [planId, setPlanId] = useState('plan-sovereign');
  const [billingCycle, setBillingCycle] = useState<'annual' | 'monthly'>('annual');
  const [initialBrands, setInitialBrands] = useState<
    Array<{
      name: string;
      industryId: string;
      category: string;
      subcategoryId: string;
      subcategoryName: string;
      description: string;
    }>
  >([{ name: '', industryId: '', category: '', subcategoryId: '', subcategoryName: '', description: '' }]);
  const [headOfficeName, setHeadOfficeName] = useState('');
  const [assignAdminNow, setAssignAdminNow] = useState(false);
  const [headOfficeAdminName, setHeadOfficeAdminName] = useState('');
  const [headOfficeAdminEmail, setHeadOfficeAdminEmail] = useState('');
  const [tempPassword, setTempPassword] = useState(() => generateEnterpriseTempPassword());
  const [showTempPw, setShowTempPw] = useState(true);

  // Initial Version 1 Master Enterprise Contract
  const [contractTitle, setContractTitle] = useState('');
  const [contractFile, setContractFile] = useState<DroppedFilePayload | null>(null);
  const [contractEffective, setContractEffective] = useState(() => new Date().toISOString().slice(0, 10));
  const [contractExpiry, setContractExpiry] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [contractNotes, setContractNotes] = useState('');

  // Result state showing one-time temporary credential + stored v1 contract
  const [createdResult, setCreatedResult] = useState<{
    enterprise: Enterprise;
    headOfficeInvitation: { adminName: string; adminEmail: string; temporaryCredential: string; note: string } | null;
  } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  useEffect(() => {
    apiRequest<{ plans: SubscriptionPlan[] }>('/subscriptions')
      .then((r) => setPlans(r.plans))
      .catch(() => {});
    apiRequest<{ items: IndustryGroup[] }>('/industries')
      .then((r) => setIndustries(r.items))
      .catch(() => {});
  }, []);

  const selectedPlan = plans.find((p) => p.id === planId);

  const handleSelectType = (nextType: 'holding_group' | 'single_enterprise') => {
    setType(nextType);
    if (nextType === 'single_enterprise') {
      setLegalEntityType((prev) => (prev === 'Holding Group' ? 'Private Limited Company (PLC)' : prev));
      setPlanId('plan-scale');
      setMaxBrands(1);
      setMaxBranches(6);
      setInitialBrands((prev) => [
        prev[0] || {
          name: displayName || '',
          industryId: '',
          category: '',
          subcategoryId: '',
          subcategoryName: '',
          description: '',
        },
      ]);
    } else {
      setLegalEntityType('Holding Group');
      setPlanId('plan-sovereign');
      setMaxBrands(6);
      setMaxBranches(0);
    }
  };

  const handleLogoFile = (file: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Please upload a PNG, JPG, WebP, or GIF image for the brand logo.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('The logo image is too large. Please choose an image smaller than 2 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
        setLogoFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const filledSocialEntries = SOCIAL_PLATFORMS.filter((p) => socialLinks[p.key].trim().length > 0);

  const stepLabels = [
    'Structure',
    'Profile & Logo',
    'Capacity',
    'Subscription',
    'Initial Brands',
    'Head Office & Contract',
    'Final Review',
  ];

  const validateStep = (s: number): boolean => {
    setError(null);
    if (s === 2) {
      if (!legalName.trim() || !displayName.trim() || !legalEntityType.trim() || !address.trim() || !contactEmail.includes('@')) {
        setError('Please fill in the legal name, display name, enterprise type, address, and a valid contact email.');
        return false;
      }
      if (!headOfficeName) setHeadOfficeName(`${displayName.trim()} Head Office`);
      if (!contractTitle) setContractTitle(`${displayName.trim()} — Master Enterprise Contract`);
      if (type === 'single_enterprise' && !initialBrands[0]?.name) {
        setInitialBrands([
          {
            name: displayName.trim(),
            industryId: initialBrands[0]?.industryId || '',
            category: initialBrands[0]?.category || '',
            subcategoryId: initialBrands[0]?.subcategoryId || '',
            subcategoryName: initialBrands[0]?.subcategoryName || '',
            description: '',
          },
        ]);
      }
    }
    if (s === 5) {
      const namedBrands = initialBrands.filter((b) => b.name.trim().length > 0);
      if (!namedBrands.some((b) => b.name.trim().length >= 2)) {
        setError('Please enter at least one initial Draft primary brand name.');
        return false;
      }
      if (namedBrands.some((b) => !b.industryId)) {
        setError('Please choose a category for each draft brand before continuing.');
        return false;
      }
    }
    if (s === 6 && assignAdminNow) {
      if (!headOfficeAdminName.trim() || !headOfficeAdminEmail.includes('@')) {
        setError('Please provide the Head Office administrator’s full name and work email.');
        return false;
      }
      if (tempPassword.trim().length < 8) {
        setError('The Head Office temporary password must be at least 8 characters long.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    if (returnToReview) {
      setReturnToReview(false);
      setStep(7);
    } else {
      setStep((s) => Math.min(7, s + 1));
    }
  };

  const editFromReview = (targetStep: number) => {
    setError(null);
    setReturnToReview(true);
    setStep(targetStep);
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const cleanedSocials: Record<string, string> = {};
      for (const p of SOCIAL_PLATFORMS) {
        if (socialLinks[p.key].trim()) {
          cleanedSocials[p.key] = socialLinks[p.key].trim();
        }
      }

      const payload: Record<string, any> = {
        type,
        legalEntityType: legalEntityType.trim(),
        logoUrl: logoUrl || null,
        socialLinks: cleanedSocials,
        legalName: legalName.trim(),
        displayName: displayName.trim(),
        primaryCategory: legalEntityType.trim(),
        country: country.trim(),
        city: city.trim(),
        address: address.trim(),
        relativeLocation: relativeLocation.trim(),
        latitude,
        longitude,
        website: website.trim(),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        description: description.trim(),
        maxBrands: type === 'holding_group' ? maxBrands : 1,
        maxBranches: type === 'single_enterprise' ? maxBranches : 0,
        planId,
        billingCycle,
        initialBrands: initialBrands
          .filter((b) => b.name.trim().length > 0)
          .map((b) => ({
            name: b.name.trim(),
            industryId: b.industryId || null,
            subcategoryId: b.subcategoryId || null,
            category: b.category.trim() || 'General',
            description: b.description.trim(),
          })),
        headOfficeName: (headOfficeName || `${displayName} Head Office`).trim(),
        assignHeadOfficeAdmin: assignAdminNow,
        ...(assignAdminNow
          ? {
              headOfficeAdminName: headOfficeAdminName.trim(),
              headOfficeAdminEmail: headOfficeAdminEmail.trim(),
              temporaryPassword: tempPassword.trim(),
            }
          : {}),
      };

      if (contractFile) {
        payload.initialContract = {
          title: contractTitle.trim() || `${displayName.trim()} — Master Enterprise Contract`,
          fileName: contractFile.fileName,
          mimeType: contractFile.mimeType,
          sizeBytes: contractFile.sizeBytes,
          fileHeaderBase64: contractFile.fileHeaderBase64,
          effectiveDate: new Date(contractEffective).toISOString(),
          expiryDate: new Date(contractExpiry).toISOString(),
          notes: contractNotes.trim() || undefined,
        };
      }

      const res = await apiRequest<any>('/enterprises', {
        method: 'POST',
        headers: { 'x-idempotency-key': idemKey },
        body: payload,
      });
      setCreatedResult(res);
      bumpDataVersion();
      pushToast(
        'success',
        `${res.enterprise.displayName} created`,
        res.headOfficeInvitation
          ? 'Head Office temporary password issued and Version 1 Master Contract archived.'
          : 'Enterprise provisioned with Version 1 Contract. Assign admins from Head Office or Administrators.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create enterprise right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-xs text-muted">
        <button
          type="button"
          onClick={() => navigate('/platform/enterprises')}
          className="inline-flex items-center gap-1.5 hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to Enterprise Directory
        </button>
      </div>

      <PageHeader
        kicker="Organization · New Enterprise Onboarding"
        title={createdResult ? 'Enterprise Provisioned' : 'Create Enterprise'}
        subtitle={
          createdResult
            ? 'Deliver the one-time temporary password to the Head Office administrator. Version 1 of the Master Contract is stored in the Document Vault.'
            : `Step ${step} of 7 · ${stepLabels[step - 1]}`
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
              <strong>{createdResult.enterprise.displayName}</strong> ({createdResult.enterprise.code}) is now active with initial Draft brands and Version 1 Master Contract stored.
            </div>
          </div>

          {createdResult.headOfficeInvitation ? (
            <div className="p-5 rounded-xl bg-elevated border border-accent/35 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Head Office One-Time Temporary Password</span>
                <span className="text-[11px] text-muted">Shown once for secure handoff</span>
              </div>
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-surface border border-line font-mono text-sm text-ink select-all">
                <span>{createdResult.headOfficeInvitation.temporaryCredential}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(createdResult.headOfficeInvitation!.temporaryCredential);
                    setCopiedCred(true);
                    pushToast('info', 'Temporary password copied');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-elevated border border-line text-xs font-sans font-medium text-ink hover:border-accent cursor-pointer"
                >
                  <SolarIcon name={copiedCred ? 'check-circle' : 'copy'} size={14} />
                  {copiedCred ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-xs text-muted">
                Assigned to <strong>{createdResult.headOfficeInvitation.adminName}</strong> (
                {createdResult.headOfficeInvitation.adminEmail}). {createdResult.headOfficeInvitation.note}
              </p>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-elevated border border-warning/35 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Head Office Admin Currently Unassigned</span>
                <StatusIndicator status="pending" label="Assign Later" />
              </div>
              <p className="text-xs text-muted leading-relaxed">
                As configured, no administrator was assigned during enterprise creation. Open the Head Office workspace to assign admins to specific brands, or assign an admin from the Administrators directory.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigate(`/enterprise/${createdResult.enterprise.id}/dashboard`)}
                  className="px-3.5 py-2 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  Open Head Office & Assign Brand Admins
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/platform/administrators')}
                  className="px-3.5 py-2 rounded-lg border border-line bg-surface text-xs font-medium text-ink hover:border-accent cursor-pointer"
                >
                  Assign from Administrators
                </button>
              </div>
            </div>
          )}

          <div className="p-4 rounded-xl bg-elevated border border-line flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-surface border border-line flex items-center justify-center text-accent">
                <SolarIcon name="document-text" active size={18} />
              </div>
              <div>
                <div className="font-semibold text-ink">
                  {contractTitle || `${createdResult.enterprise.displayName} — Master Enterprise Contract`}
                </div>
                <div className="text-muted">
                  Stored as <strong>Version 1 (v1)</strong> · Active until {formatDateShort(contractExpiry)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/platform/documents')}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              View in Contract Vault →
            </button>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/platform/enterprises')}
              className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
            >
              Enterprise Directory
            </button>
            <button
              type="button"
              onClick={() => navigate(`/platform/enterprises/${createdResult.enterprise.id}`)}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Open Enterprise Workspace
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="space-y-5">
          {/* Interactive 7-step progress indicator */}
          <div className="grid grid-cols-7 gap-2">
            {stepLabels.map((lbl, idx) => {
              const sNum = idx + 1;
              const isCurrent = sNum === step;
              const isDone = sNum < step;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    if (isDone) {
                      setReturnToReview(false);
                      setStep(sNum);
                    }
                  }}
                  className={`text-left space-y-1.5 ${isDone ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <div
                    className={`h-1.5 rounded-full transition-colors ${
                      isCurrent || isDone ? 'bg-accent' : 'bg-line'
                    }`}
                  />
                  <div
                    className={`text-[10px] truncate hidden sm:block ${
                      isCurrent ? 'text-ink font-semibold' : 'text-muted'
                    }`}
                  >
                    {sNum}. {lbl}
                  </div>
                </button>
              );
            })}
          </div>

          {returnToReview && step < 7 && (
            <div className="p-3.5 rounded-xl bg-accent/[0.06] border border-accent/30 flex items-center justify-between gap-3 text-xs">
              <span className="text-ink font-medium">Editing {stepLabels[step - 1]} from Final Review</span>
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
                <h2 className="font-editorial text-2xl text-ink">Choose Organizational Structure</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => handleSelectType('holding_group')}
                    className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                      type === 'holding_group' ? 'border-accent bg-accent/[0.05]' : 'border-line bg-elevated hover:border-muted'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-surface border border-line flex items-center justify-center text-accent mb-3">
                      <SolarIcon name="buildings-2" active={type === 'holding_group'} size={20} />
                    </div>
                    <div className="font-editorial text-2xl text-ink">Holding Group</div>
                    <p className="text-xs text-muted mt-1.5 leading-relaxed">
                      Manages multiple independent primary brands under a unified Head Office (e.g. MIDROC governing Sheraton and MOHA).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectType('single_enterprise')}
                    className={`p-5 rounded-2xl border text-left transition-colors cursor-pointer ${
                      type === 'single_enterprise' ? 'border-accent bg-accent/[0.05]' : 'border-line bg-elevated hover:border-muted'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-surface border border-line flex items-center justify-center text-accent mb-3">
                      <SolarIcon name="city" active={type === 'single_enterprise'} size={20} />
                    </div>
                    <div className="font-editorial text-2xl text-ink">Single Enterprise</div>
                    <p className="text-xs text-muted mt-1.5 leading-relaxed">
                      Operates one primary brand with multiple physical branches and one active Headquarters (e.g. Haile Resort).
                    </p>
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Enterprise Profile, Brand Logo & Social Links</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Define the legal entity type, upload the enterprise brand logo, and optionally add official social channels.
                  </p>
                </div>

                {/* Brand Logo Uploader */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setLogoDragging(true);
                  }}
                  onDragLeave={() => setLogoDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setLogoDragging(false);
                    const f = e.dataTransfer.files?.[0] || null;
                    handleLogoFile(f);
                  }}
                  className={`p-4 rounded-2xl border-2 border-dashed transition-all flex flex-col sm:flex-row items-center gap-4 ${
                    logoDragging
                      ? 'border-accent bg-accent/10 scale-[1.01]'
                      : 'border-line bg-elevated/60 hover:border-accent/50'
                  }`}
                >
                  <div className="w-20 h-20 rounded-2xl bg-surface border border-line flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                    {logoUrl ? (
                      <img src={logoUrl} alt="Brand logo preview" className="w-full h-full object-contain p-1.5" />
                    ) : (
                      <SolarIcon name="gallery-add" active size={28} className="text-accent" />
                    )}
                  </div>
                  <div className="flex-1 text-center sm:text-left min-w-0">
                    <div className="text-sm font-semibold text-ink">
                      {logoUrl ? 'Brand logo uploaded' : 'Upload Brand Logo'}
                    </div>
                    <p className="text-xs text-muted mt-0.5">
                      {logoUrl
                        ? logoFileName || 'Ready to display across workspaces and directory'
                        : 'Drag and drop a PNG, JPG, or WebP logo here, or browse from your device (max 2 MB).'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="px-3.5 py-2 rounded-xl bg-surface border border-line text-xs font-medium text-ink hover:border-accent transition-colors cursor-pointer">
                      {logoUrl ? 'Replace logo' : 'Choose logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          handleLogoFile(e.target.files?.[0] || null);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoUrl(null);
                          setLogoFileName('');
                        }}
                        className="px-3 py-2 rounded-xl border border-danger/30 text-xs font-medium text-danger hover:bg-danger/10 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1">Legal name *</label>
                    <input
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="e.g. Rift Valley Investments P.L.C."
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1">Display name *</label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Rift Valley Group"
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-ink mb-1">Enterprise type (Legal entity) *</label>
                    <select
                      value={legalEntityType}
                      onChange={(e) => setLegalEntityType(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                    >
                      {LEGAL_ENTITY_TYPES.map((entityOpt) => (
                        <option key={entityOpt} value={entityOpt}>
                          {entityOpt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <LocationPickerWithMap
                      showCityCountry
                      label="Registered address *"
                      placeholder="Start typing street, district, or landmark (auto-suggests)..."
                      value={{
                        address,
                        city,
                        country,
                        relativeLocation,
                        latitude,
                        longitude,
                      }}
                      onChange={(loc) => {
                        setAddress(loc.address);
                        if (loc.city !== undefined) setCity(loc.city);
                        if (loc.country !== undefined) setCountry(loc.country);
                        setRelativeLocation(loc.relativeLocation);
                        setLatitude(loc.latitude);
                        setLongitude(loc.longitude);
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1">Contact email *</label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="office@enterprise.demo.enterprise.local"
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1">Contact phone *</label>
                    <input
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-ink mb-1">Executive description</label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Brief overview of the enterprise and its operating footprint..."
                      className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>
                </div>

                {/* Optional Social Media Links Section */}
                <div className="rounded-2xl border border-line bg-elevated/50 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowSocialSection((prev) => !prev)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-elevated transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-surface border border-line flex items-center justify-center text-accent">
                        <SolarIcon name="global" active size={18} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-ink">
                          Website & Social Media Links{' '}
                          <span className="font-normal text-muted">(Optional)</span>
                        </div>
                        <div className="text-[11px] text-muted mt-0.5">
                          {filledSocialEntries.length > 0 || website.trim()
                            ? `${filledSocialEntries.length + (website.trim() ? 1 : 0)} channel(s) added`
                            : 'Add official website, LinkedIn, Instagram, Facebook, X, TikTok, or YouTube'}
                        </div>
                      </div>
                    </div>
                    <SolarIcon
                      name={showSocialSection ? 'alt-arrow-up' : 'alt-arrow-down'}
                      size={18}
                      className="text-muted shrink-0"
                    />
                  </button>

                  {showSocialSection && (
                    <div className="p-4 pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-ink mb-1">Official Website</label>
                        <input
                          type="url"
                          value={website}
                          onChange={(e) => setWebsite(e.target.value)}
                          placeholder="https://www.your-enterprise.com"
                          className="w-full h-10 px-3.5 rounded-xl bg-surface border border-line text-xs text-ink"
                        />
                      </div>
                      {SOCIAL_PLATFORMS.map((platform) => (
                        <div key={platform.key}>
                          <label className="block text-xs font-medium text-ink mb-1">{platform.label}</label>
                          <input
                            type="url"
                            value={socialLinks[platform.key]}
                            onChange={(e) =>
                              setSocialLinks((prev) => ({ ...prev, [platform.key]: e.target.value }))
                            }
                            placeholder={platform.placeholder}
                            className="w-full h-10 px-3.5 rounded-xl bg-surface border border-line text-xs text-ink"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <h2 className="font-editorial text-2xl text-ink">Operational Capacity Ceiling</h2>
                {type === 'holding_group' ? (
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">
                      Maximum primary brands capacity (1–12)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={maxBrands}
                      onChange={(e) => setMaxBrands(Number(e.target.value))}
                      className="w-40 h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
                    />
                    <p className="text-xs text-muted mt-2">
                      Both this configured ceiling and the selected subscription plan limit are enforced automatically.
                    </p>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1.5">
                      Maximum branches capacity under primary brand (1–15)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={maxBranches}
                      onChange={(e) => setMaxBranches(Number(e.target.value))}
                      className="w-40 h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
                    />
                    <p className="text-xs text-muted mt-2">
                      Branches belong strictly to the primary brand. One active branch can be designated Headquarters.
                    </p>
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <h2 className="font-editorial text-2xl text-ink">Subscription Plan & Billing Cycle</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {plans.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPlanId(p.id)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        planId === p.id ? 'border-accent bg-accent/[0.06]' : 'border-line bg-elevated'
                      }`}
                    >
                      <div className="text-sm font-semibold text-ink">{p.name}</div>
                      <div className="text-lg font-semibold tabular-nums text-ink mt-1">
                        {formatCurrency(billingCycle === 'annual' ? p.annualPriceUsd : p.monthlyPriceUsd)}
                        <span className="text-xs font-normal text-muted">/{billingCycle === 'annual' ? 'yr' : 'mo'}</span>
                      </div>
                      <div className="text-[11px] text-muted mt-2">
                        Up to {p.maxBrands} brands · {p.maxBranches} branches
                      </div>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <span className="text-xs font-medium text-ink">Billing cycle:</span>
                  {(['annual', 'monthly'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBillingCycle(c)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                        billingCycle === c ? 'border-accent bg-accent/10 text-accent' : 'border-line text-muted'
                      }`}
                    >
                      {c === 'annual' ? 'Annual' : 'Monthly'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Initial Draft Brands</h2>
                  <p className="text-xs text-muted mt-1">
                    Initial primary brands begin in Draft status so the Head Office team can complete setup before activation. Choose a category and an optional subcategory for each brand.
                  </p>
                </div>
                {initialBrands.map((b, idx) => {
                  const brandIndustry = industries.find((ind) => ind.id === b.industryId);
                  const brandSubcategories = brandIndustry?.subcategories || [];
                  return (
                    <div key={idx} className="p-4 rounded-xl bg-elevated border border-line space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Draft Brand {idx + 1}
                        </span>
                        {initialBrands.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setInitialBrands((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-xs font-medium text-danger hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">Brand name *</label>
                          <input
                            value={b.name}
                            onChange={(e) =>
                              setInitialBrands((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                              )
                            }
                            placeholder={idx === 0 ? 'e.g. Sheraton' : 'e.g. MOHA'}
                            className="w-full h-10 px-3 rounded-lg bg-surface border border-line text-sm text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">Category *</label>
                          <select
                            value={b.industryId}
                            onChange={(e) => {
                              const nextIndId = e.target.value;
                              const nextInd = industries.find((ind) => ind.id === nextIndId);
                              setInitialBrands((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        industryId: nextIndId,
                                        category: nextInd?.name || '',
                                        subcategoryId: '',
                                        subcategoryName: '',
                                      }
                                    : it
                                )
                              );
                            }}
                            className="w-full h-10 px-3 rounded-lg bg-surface border border-line text-sm text-ink"
                          >
                            <option value="">Select a category...</option>
                            {industries.map((ind) => (
                              <option key={ind.id} value={ind.id}>
                                {ind.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">
                            Subcategory <span className="font-normal text-muted">(Optional)</span>
                          </label>
                          <select
                            value={b.subcategoryId}
                            disabled={!b.industryId || brandSubcategories.length === 0}
                            onChange={(e) => {
                              const nextSubId = e.target.value;
                              const nextSub = brandSubcategories.find((s) => s.id === nextSubId);
                              setInitialBrands((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                        ...it,
                                        subcategoryId: nextSubId,
                                        subcategoryName: nextSub?.name || '',
                                      }
                                    : it
                                )
                              );
                            }}
                            className="w-full h-10 px-3 rounded-lg bg-surface border border-line text-sm text-ink disabled:opacity-55 disabled:cursor-not-allowed"
                          >
                            <option value="">
                              {!b.industryId
                                ? 'Select a category first'
                                : brandSubcategories.length === 0
                                  ? 'No subcategories available'
                                  : 'None (Optional)'}
                            </option>
                            {brandSubcategories.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {type === 'holding_group' && initialBrands.length < maxBrands && (
                  <button
                    type="button"
                    onClick={() =>
                      setInitialBrands((prev) => [
                        ...prev,
                        {
                          name: '',
                          industryId: '',
                          category: '',
                          subcategoryId: '',
                          subcategoryName: '',
                          description: '',
                        },
                      ])
                    }
                    className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SolarIcon name="add-circle" size={16} />
                    Add another initial Draft brand ({initialBrands.length}/{maxBrands})
                  </button>
                )}
              </div>
            )}

            {step === 6 && (
              <div className="space-y-6">
                {/* Head Office Setup & Optional Immediate Admin */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <RoleIconLabel role="enterprise_head_office_admin" showText={false} size={18} />
                    <h2 className="font-editorial text-2xl text-ink">Head Office & Administrator Assignment</h2>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink mb-1">Head Office display name</label>
                    <input
                      value={headOfficeName}
                      onChange={(e) => setHeadOfficeName(e.target.value)}
                      placeholder={`${displayName || 'Enterprise'} Head Office`}
                      className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setAssignAdminNow(false)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        !assignAdminNow ? 'border-accent bg-accent/[0.06]' : 'border-line bg-elevated hover:border-muted'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">Leave Unassigned for Now</span>
                        {!assignAdminNow && <SolarIcon name="check-circle" active size={16} className="text-accent" />}
                      </div>
                      <p className="text-[11px] text-muted mt-1 leading-relaxed">
                        Create the enterprise without an admin right away. Assign admins later when the Head Office opens or from Administrators.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssignAdminNow(true)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        assignAdminNow ? 'border-accent bg-accent/[0.06]' : 'border-line bg-elevated hover:border-muted'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">Assign Head Office Admin Now</span>
                        {assignAdminNow && <SolarIcon name="check-circle" active size={16} className="text-accent" />}
                      </div>
                      <p className="text-[11px] text-muted mt-1 leading-relaxed">
                        Optionally provision a Head Office Administrator and one-time temporary password immediately.
                      </p>
                    </button>
                  </div>

                  {assignAdminNow && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">Assigned administrator full name *</label>
                          <input
                            value={headOfficeAdminName}
                            onChange={(e) => setHeadOfficeAdminName(e.target.value)}
                            placeholder="e.g. Almaz Tadesse"
                            className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">Administrator email *</label>
                          <input
                            type="email"
                            value={headOfficeAdminEmail}
                            onChange={(e) => setHeadOfficeAdminEmail(e.target.value)}
                            placeholder="admin@newent.demo.enterprise.local"
                            className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                          />
                        </div>
                      </div>

                      {/* Temporary Password Box */}
                      <div className="p-4 rounded-xl bg-elevated border border-line space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-ink">
                              Temporary Onboarding Password *
                            </label>
                            <p className="text-[11px] text-muted mt-0.5">
                              Used for the Head Office Admin’s first sign-in. Stored securely as a hash and revoked once they set a permanent password.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setTempPassword(generateEnterpriseTempPassword())}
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
                            className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-surface border border-line text-sm font-mono text-ink"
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
                    </>
                  )}
                </div>

                {/* Initial Version 1 Enterprise Contract Upload */}
                <div className="pt-5 border-t border-line space-y-4">
                  <div>
                    <h3 className="font-editorial text-2xl text-ink">Master Enterprise Contract (Version 1)</h3>
                    <p className="text-xs text-muted mt-0.5">
                      Attach the signed Master Agreement now to automatically store Version 1 (v1) in the Contract Vault. When this contract nears expiry, you can upload a renewed Version 2.
                    </p>
                  </div>

                  <DocumentDropzone
                    file={contractFile}
                    onFileSelected={(payload) => {
                      setContractFile(payload);
                      setError(null);
                    }}
                    onClear={() => setContractFile(null)}
                    onError={(msg) => setError(msg)}
                    label="Drop the signed Version 1 contract here"
                    sampleName={`${(displayName || 'Enterprise').replace(/\s+/g, '_')}_Master_Contract_v1.pdf`}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-ink mb-1">Contract Title</label>
                      <input
                        value={contractTitle}
                        onChange={(e) => setContractTitle(e.target.value)}
                        placeholder={`${displayName || 'Enterprise'} — Master Enterprise Contract`}
                        className="w-full h-10 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-ink mb-1">Effective Date</label>
                      <input
                        type="date"
                        value={contractEffective}
                        onChange={(e) => setContractEffective(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-ink mb-1">Contract Expiry Date</label>
                      <input
                        type="date"
                        value={contractExpiry}
                        onChange={(e) => setContractExpiry(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-ink mb-1">Contract Version</label>
                      <div className="h-10 px-3.5 rounded-xl bg-surface border border-line flex items-center text-xs font-mono font-semibold text-accent">
                        v1 · Initial Agreement
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-editorial text-2xl text-ink">Final Review</h2>
                  <p className="text-xs text-muted mt-0.5">
                    Review every section below before provisioning. Click Edit on any section to jump straight back and make changes.
                  </p>
                </div>

                {/* Section 1: Structure & Details */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">1. Structure & Enterprise Details</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => editFromReview(1)}
                        className="text-accent font-medium hover:underline cursor-pointer"
                      >
                        Edit structure
                      </button>
                      <button
                        type="button"
                        onClick={() => editFromReview(2)}
                        className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                      >
                        <SolarIcon name="pen-new-square" size={14} />
                        Edit details
                      </button>
                    </div>
                  </div>
                  <div className="flex items-start gap-4">
                    {logoUrl && (
                      <div className="w-14 h-14 rounded-xl bg-surface border border-line overflow-hidden shrink-0 flex items-center justify-center">
                        <img src={logoUrl} alt="Enterprise logo" className="w-full h-full object-contain p-1" />
                      </div>
                    )}
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <span className="text-muted block">Enterprise</span>
                        <span className="font-semibold text-ink">
                          {displayName} ({legalName})
                        </span>
                      </div>
                      <div>
                        <span className="text-muted block">Structure</span>
                        <span className="font-medium text-ink">
                          {type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted block">Enterprise Type (Legal Entity)</span>
                        <span className="font-medium text-ink">{legalEntityType}</span>
                      </div>
                      <div>
                        <span className="text-muted block">Location & Contact</span>
                        <span className="text-ink">
                          {city}, {country} · {contactEmail}
                        </span>
                      </div>
                      {(website.trim() || filledSocialEntries.length > 0) && (
                        <div className="sm:col-span-2 pt-1">
                          <span className="text-muted block mb-1">Website & Social Media</span>
                          <div className="flex flex-wrap gap-2">
                            {website.trim() && (
                              <span className="px-2.5 py-1 rounded-lg bg-surface border border-line text-ink">
                                Website: {website.trim()}
                              </span>
                            )}
                            {filledSocialEntries.map((p) => (
                              <span key={p.key} className="px-2.5 py-1 rounded-lg bg-surface border border-line text-ink">
                                {p.label}: {socialLinks[p.key].trim()}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Section 2: Capacity & Subscription */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">2. Capacity & Subscription Plan</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => editFromReview(3)}
                        className="text-accent font-medium hover:underline cursor-pointer"
                      >
                        Edit capacity
                      </button>
                      <button
                        type="button"
                        onClick={() => editFromReview(4)}
                        className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                      >
                        <SolarIcon name="pen-new-square" size={14} />
                        Edit plan
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-muted block">Configured Ceiling</span>
                      <span className="font-medium text-ink tabular-nums">
                        {type === 'holding_group' ? `Max ${maxBrands} primary brands` : `Max ${maxBranches} branches`}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">Subscription Tier</span>
                      <span className="font-medium text-ink">
                        {selectedPlan?.name} ({billingCycle})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Section 3: Initial Draft Brands */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">3. Initial Draft Brands</span>
                    <button
                      type="button"
                      onClick={() => editFromReview(5)}
                      className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                    >
                      <SolarIcon name="pen-new-square" size={14} />
                      Edit brands
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {initialBrands
                      .filter((b) => b.name.trim())
                      .map((b, i) => (
                        <span key={i} className="px-3 py-1 rounded-lg bg-surface border border-line text-ink font-medium">
                          {b.name}{' '}
                          <span className="text-muted font-normal">
                            ({b.category || 'General'}
                            {b.subcategoryName ? ` · ${b.subcategoryName}` : ''})
                          </span>
                        </span>
                      ))}
                  </div>
                </div>

                {/* Section 4: Head Office Admin, Temporary Password & Initial v1 Contract */}
                <div className="p-4 rounded-xl bg-elevated border border-line space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-line">
                    <span className="font-semibold text-ink">4. Head Office Admin, Temp Password & Contract (v1)</span>
                    <button
                      type="button"
                      onClick={() => editFromReview(6)}
                      className="inline-flex items-center gap-1 text-accent font-medium hover:underline cursor-pointer"
                    >
                      <SolarIcon name="pen-new-square" size={14} />
                      Edit section
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <span className="text-muted block">Head Office Admin</span>
                      <span className="font-semibold text-ink">
                        {assignAdminNow
                          ? `${headOfficeAdminName} · ${headOfficeAdminEmail}`
                          : 'Unassigned (assign from Head Office or Administrators)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">Temporary Onboarding Password</span>
                      <span className="font-mono font-semibold text-ink">
                        {assignAdminNow ? tempPassword : 'Not issued yet'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">Version 1 Enterprise Contract</span>
                      <span className="font-medium text-ink">
                        {contractFile ? contractFile.fileName : `${displayName || 'Enterprise'}_Master_Contract_v1.pdf (Auto-generated record)`}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted block">Contract Term</span>
                      <span className="text-ink tabular-nums">
                        {formatDateShort(contractEffective)} → {formatDateShort(contractExpiry)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Wizard Navigation Controls */}
            <div className="pt-4 border-t border-line flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (step > 1) {
                    setReturnToReview(false);
                    setStep((s) => s - 1);
                  } else {
                    navigate('/platform/enterprises');
                  }
                }}
                className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                {step > 1 ? 'Previous' : 'Cancel'}
              </button>
              {step < 7 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  {returnToReview ? 'Save & Return to Review' : `Continue to ${stepLabels[step]}`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSubmit}
                  className="px-6 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Creating enterprise...' : 'Create Enterprise & Archive v1 Contract'}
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
// ENTERPRISE DIRECTORY (STRUCTURE CARDS + FILTERED TABLES)
// ============================================================

export const EnterpriseDirectoryPage: React.FC<{
  initialType?: 'holding_group' | 'single_enterprise' | null;
  onOpenCreate: () => void;
}> = ({ initialType = null, onOpenCreate }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [selectedType, setSelectedType] = useState<'holding_group' | 'single_enterprise' | null>(initialType);
  const [summary, setSummary] = useState<any>(null);
  const [items, setItems] = useState<Enterprise[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);

  // Action modals
  const [suspendTarget, setSuspendTarget] = useState<Enterprise | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<Enterprise | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiveConfirm, setArchiveConfirm] = useState('');
  const [editTarget, setEditTarget] = useState<Enterprise | null>(null);
  const [editName, setEditName] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editCap, setEditCap] = useState(5);
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    setSelectedType(initialType);
  }, [initialType]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const sum = await apiRequest('/enterprises/summary');
      setSummary(sum);
      if (selectedType) {
        const qs = new URLSearchParams({ type: selectedType });
        if (statusFilter !== 'all') qs.set('status', statusFilter);
        if (search.trim()) qs.set('search', search.trim());
        const list = await apiRequest<{ items: Enterprise[] }>(`/enterprises?${qs.toString()}`);
        setItems(list.items);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load enterprises.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [selectedType, statusFilter, search, dataVersion]);

  const handleSuspend = async () => {
    if (!suspendTarget) return;
    setBusyAction(true);
    try {
      await apiRequest(`/enterprises/${suspendTarget.id}/suspend`, {
        method: 'POST',
        body: { reason: suspendReason },
      });
      pushToast('success', `${suspendTarget.displayName} suspended`, 'Recorded in global Audit Logs.');
      setSuspendTarget(null);
      setSuspendReason('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Suspension failed', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestore = async (ent: Enterprise) => {
    try {
      await apiRequest(`/enterprises/${ent.id}/restore`, { method: 'POST' });
      pushToast('success', `${ent.displayName} restored to Active`);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Restore failed', err.message);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setBusyAction(true);
    try {
      await apiRequest(`/enterprises/${archiveTarget.id}/archive`, {
        method: 'POST',
        body: { reason: archiveReason, confirmName: archiveConfirm },
      });
      pushToast('success', `${archiveTarget.displayName} archived`, 'Moved to read-only archive state.');
      setArchiveTarget(null);
      setArchiveReason('');
      setArchiveConfirm('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Archival failed', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    setBusyAction(true);
    try {
      await apiRequest(`/enterprises/${editTarget.id}`, {
        method: 'PATCH',
        body: {
          displayName: editName,
          city: editCity,
          ...(editTarget.type === 'holding_group' ? { maxBrands: editCap } : { maxBranches: editCap }),
        },
      });
      pushToast('success', 'Enterprise updated');
      setEditTarget(null);
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Update failed', err.message);
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Organization"
        title={
          selectedType === 'holding_group'
            ? 'Holding Groups'
            : selectedType === 'single_enterprise'
            ? 'Single Enterprises'
            : 'Enterprise Directory'
        }
        subtitle={
          selectedType === 'holding_group'
            ? 'Parent organizations governing multiple independent primary brands.'
            : selectedType === 'single_enterprise'
            ? 'Standalone enterprises operating one primary brand and physical branches.'
            : 'Select an organizational structure to inspect registered enterprises, capacity, and governance status.'
        }
        action={
          <>
            {selectedType && (
              <button
                type="button"
                onClick={() => navigate('/platform/enterprises')}
                className="h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                All structures
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadCsvExport('scope=enterprises', 'meridian-enterprises.csv');
                  pushToast('success', 'CSV report exported');
                } catch (err: any) {
                  pushToast('error', 'Export failed', err.message);
                }
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
            >
              <SolarIcon name="download-minimalistic" size={16} />
              Export CSV
            </button>
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              <SolarIcon name="add-circle" active size={16} />
              Create enterprise
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* First Screen: Two Principal Structure Cards */}
      {!selectedType && summary && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            {
              key: 'holding_group' as const,
              title: 'Holding Groups',
              desc: 'Organizations managing multiple primary brands under a unified Head Office.',
              icon: 'buildings-2',
              stats: summary.holdingGroups,
              route: '/platform/enterprises/holding-groups',
            },
            {
              key: 'single_enterprise' as const,
              title: 'Single Enterprises',
              desc: 'Standalone enterprises managing one primary brand and physical branch locations.',
              icon: 'city',
              stats: summary.singleEnterprises,
              route: '/platform/enterprises/single-enterprises',
            },
          ].map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => navigate(card.route)}
              className="text-left p-7 rounded-2xl bg-surface border border-line hover:border-accent/60 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="w-12 h-12 rounded-xl bg-elevated border border-line flex items-center justify-center text-accent">
                  <SolarIcon name={card.icon} active size={24} />
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                  Open directory
                  <SolarIcon name="arrow-right" size={15} />
                </span>
              </div>
              <h2 className="font-editorial text-3xl text-ink mt-5">{card.title}</h2>
              <p className="text-sm text-muted mt-1.5 leading-relaxed">{card.desc}</p>

              <div className="mt-6 pt-5 border-t border-line grid grid-cols-4 gap-3">
                <div>
                  <div className="text-[11px] text-muted">Total</div>
                  <div className="text-lg font-semibold tabular-nums text-ink mt-0.5">{card.stats.total}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Active</div>
                  <div className="text-lg font-semibold tabular-nums text-success mt-0.5">{card.stats.active}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Suspended</div>
                  <div className="text-lg font-semibold tabular-nums text-danger mt-0.5">{card.stats.suspended}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">Draft</div>
                  <div className="text-lg font-semibold tabular-nums text-warning mt-0.5">{card.stats.draft}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Enterprise Table View */}
      {selectedType && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <SolarIcon name="magnifer" size={16} className="absolute left-3.5 top-3 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by enterprise name or ID..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-surface border border-line text-sm text-ink placeholder:text-muted"
              />
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
              {['all', 'active', 'suspended', 'draft'].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                    statusFilter === s ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : items.length === 0 ? (
            <EmptyState
              icon="buildings-2"
              title="No matching enterprises"
              description="Adjust your search filter or create a new enterprise under this organizational structure."
              action={
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
                >
                  Create enterprise
                </button>
              }
            />
          ) : (
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                      <th className="py-3.5 px-5">Enterprise</th>
                      <th className="py-3.5 px-4">Enterprise ID</th>
                      <th className="py-3.5 px-4">Enterprise Type</th>
                      <th className="py-3.5 px-4">Subscription</th>
                      <th className="py-3.5 px-4">
                        {selectedType === 'holding_group' ? 'Brands used / max' : 'Branches used / max'}
                      </th>
                      <th className="py-3.5 px-4">Admins</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Created</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {items.map((ent) => (
                      <tr
                        key={ent.id}
                        onClick={() => navigate(`/platform/enterprises/${ent.id}`)}
                        className="hover:bg-elevated/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            {ent.logoUrl ? (
                              <img
                                src={ent.logoUrl}
                                alt={ent.displayName}
                                className="w-8 h-8 rounded-lg object-contain bg-elevated border border-line p-0.5 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-elevated border border-line flex items-center justify-center text-xs font-semibold text-accent shrink-0">
                                {ent.displayName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span className="font-semibold text-ink truncate">{ent.displayName}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-muted">{ent.code}</td>
                        <td className="py-3.5 px-4 text-xs text-ink">
                          {ent.legalEntityType || ent.primaryIndustryName}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-ink">
                          {ent.subscriptionPlanName}
                        </td>
                        <td className="py-3.5 px-4">
                          {selectedType === 'holding_group' ? (
                            <CapacityBar used={ent.brandsUsed} max={ent.maxBrands} unit="brands" />
                          ) : (
                            <CapacityBar used={ent.branchesUsed} max={ent.maxBranches} unit="branches" />
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums text-ink">
                          {ent.adminCount === 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning/10 text-warning font-medium">
                              Unassigned
                            </span>
                          ) : (
                            ent.adminCount
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator status={ent.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted tabular-nums whitespace-nowrap">
                          {formatDateShort(ent.createdAt)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <ActionMenu
                            ariaLabel={`Actions for ${ent.displayName}`}
                            items={[
                              {
                                label: 'View enterprise',
                                icon: 'eye',
                                onClick: () => navigate(`/platform/enterprises/${ent.id}`),
                              },
                              {
                                label: 'Open Head Office',
                                icon: 'buildings-2',
                                onClick: () => navigate(`/enterprise/${ent.id}/dashboard`),
                              },
                              {
                                label: 'Edit enterprise',
                                icon: 'pen-new-square',
                                onClick: () => {
                                  setEditTarget(ent);
                                  setEditName(ent.displayName);
                                  setEditCity(ent.city);
                                  setEditCap(ent.type === 'holding_group' ? ent.maxBrands : ent.maxBranches);
                                },
                              },
                              {
                                label: 'Manage administrators',
                                icon: 'users-group-rounded',
                                onClick: () => navigate(`/platform/enterprises/${ent.id}?tab=administrators`),
                              },
                              {
                                label: 'View subscription',
                                icon: 'card',
                                onClick: () => navigate(`/platform/enterprises/${ent.id}?tab=subscription`),
                              },
                              ...(ent.status === 'suspended'
                                ? [
                                    {
                                      label: 'Restore enterprise',
                                      icon: 'restart',
                                      dividerBefore: true,
                                      onClick: () => handleRestore(ent),
                                    },
                                  ]
                                : [
                                    {
                                      label: 'Suspend enterprise',
                                      icon: 'forbidden-circle',
                                      destructive: true,
                                      dividerBefore: true,
                                      onClick: () => setSuspendTarget(ent),
                                    },
                                  ]),
                              {
                                label: 'Archive enterprise',
                                icon: 'archive-minimalistic',
                                destructive: true,
                                onClick: () => setArchiveTarget(ent),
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
        </div>
      )}

      {/* Suspend Enterprise Modal (Section 20.3) */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title="Suspend enterprise"
        description={
          suspendTarget
            ? `Suspending ${suspendTarget.displayName} pauses new brand, branch, and listing creation across ${suspendTarget.adminCount} assigned administrators while preserving existing records.`
            : ''
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSuspendTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyAction || suspendReason.trim().length < 6}
              onClick={handleSuspend}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {busyAction ? 'Suspending...' : 'Suspend enterprise'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-xs font-medium text-ink">Compliance / governance reason *</label>
          <textarea
            rows={3}
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="Explain why this enterprise is being suspended..."
            className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
          />
        </div>
      </Modal>

      {/* Archive Enterprise Modal (Section 20.3 - requires typing exact name) */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Archive enterprise"
        description={
          archiveTarget
            ? `Archiving transitions ${archiveTarget.displayName} into read-only retention. Records are never permanently deleted and may be restored subject to platform policy.`
            : ''
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                busyAction ||
                archiveReason.trim().length < 6 ||
                archiveConfirm.trim() !== archiveTarget?.displayName
              }
              onClick={handleArchive}
              className="px-4 py-2 rounded-xl bg-danger text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {busyAction ? 'Archiving...' : 'Archive enterprise'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Archival reason *</label>
            <textarea
              rows={2}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Type <strong>{archiveTarget?.displayName}</strong> to confirm archival *
            </label>
            <input
              value={archiveConfirm}
              onChange={(e) => setArchiveConfirm(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </div>
      </Modal>

      {/* Edit Enterprise Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit ${editTarget?.displayName || 'enterprise'}`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleSaveEdit}
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Save changes
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Display name</label>
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">City</label>
            <input
              value={editCity}
              onChange={(e) => setEditCity(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              {editTarget?.type === 'holding_group' ? 'Maximum primary brands' : 'Maximum branches'}
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={editCap}
              onChange={(e) => setEditCap(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm tabular-nums text-ink"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};

// ============================================================
// ENTERPRISE DETAIL WORKSPACE (Section 5.6 - 6 Tabs)
// ============================================================

export const EnterpriseDetailWorkspace: React.FC<{ enterpriseId: string }> = ({ enterpriseId }) => {
  const { navigate, dataVersion, pushToast, bumpDataVersion, hasPerm } = useApp();
  const [payload, setPayload] = useState<{
    enterprise: Enterprise;
    brands: Brand[];
    branches: Branch[];
    listings: Listing[];
    linkedRequests: LinkingRequest[];
    subscription: EnterpriseSubscription | null;
    documents: DocumentRecord[];
    activities: any[];
    administrators: UserProfile[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'brands' | 'administrators' | 'subscription' | 'documents' | 'activity'>(
    () => {
      const qs = new URLSearchParams(window.location.search).get('tab');
      if (qs && ['overview', 'brands', 'administrators', 'subscription', 'documents', 'activity'].includes(qs)) {
        return qs as any;
      }
      return 'overview';
    }
  );

  // Add brand modal & row-click detail modals
  const [addBrandOpen, setAddBrandOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandCategory, setNewBrandCategory] = useState('');
  const [newBrandDesc, setNewBrandDesc] = useState('');
  const [selectedAdmin, setSelectedAdmin] = useState<UserProfile | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentRecord | null>(null);
  const [assignTarget, setAssignTarget] = useState<AssignTarget | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<any>(`/enterprises/${enterpriseId}`);
      setPayload(res);
    } catch (err: any) {
      setError(err.message || 'Unable to load enterprise workspace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [enterpriseId, dataVersion]);

  if (loading) return <SkeletonRows rows={7} />;
  if (error || !payload) {
    return (
      <div className="space-y-4">
        <ErrorBanner message={error || 'Enterprise not accessible.'} onRetry={load} />
        <button
          type="button"
          onClick={() => navigate('/platform/enterprises')}
          className="text-xs font-medium text-accent hover:underline cursor-pointer"
        >
          Return to Enterprise Directory
        </button>
      </div>
    );
  }

  const { enterprise, brands, branches, subscription, documents, activities, administrators } = payload;

  const handleActivateBrand = async (brand: Brand) => {
    try {
      await apiRequest(`/brands/${brand.id}`, { method: 'PATCH', body: { status: 'active' } });
      pushToast('success', `${brand.name} activated`, 'Brand is now Active.');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Activation failed', err.message);
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/enterprises/${enterprise.id}/brands`, {
        method: 'POST',
        body: { name: newBrandName, category: newBrandCategory || enterprise.primaryCategory, description: newBrandDesc },
      });
      pushToast('success', `${newBrandName} created as Draft`);
      setAddBrandOpen(false);
      setNewBrandName('');
      setNewBrandCategory('');
      setNewBrandDesc('');
      bumpDataVersion();
    } catch (err: any) {
      pushToast('error', 'Could not create brand', err.message);
    }
  };

  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'brands', label: enterprise.type === 'holding_group' ? `Brands (${brands.length})` : `Brand & Branches (${branches.length})` },
    { id: 'administrators', label: `Administrators (${administrators.length})` },
    { id: 'subscription', label: 'Subscription' },
    { id: 'documents', label: `Documents (${documents.length})` },
    { id: 'activity', label: 'Activity' },
  ];

  return (
    <div className="space-y-6">
      {/* Consistent Enterprise Header */}
      <div className="bg-surface border border-line rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            {enterprise.logoUrl ? (
              <div className="w-16 h-16 rounded-2xl bg-elevated border border-line flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={enterprise.logoUrl}
                  alt={enterprise.displayName}
                  className="w-full h-full object-contain p-1.5"
                />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-elevated border border-line flex items-center justify-center font-editorial text-2xl text-accent shrink-0">
                {enterprise.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted">
                <span className="font-mono">{enterprise.code}</span>
                <span aria-hidden="true">·</span>
                <span>{enterprise.type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}</span>
                <span aria-hidden="true">·</span>
                <span>{enterprise.legalEntityType || enterprise.primaryIndustryName}</span>
                <span aria-hidden="true">·</span>
                <StatusIndicator status={enterprise.status} />
              </div>
              <h1 className="font-editorial text-4xl text-ink">{enterprise.displayName}</h1>
              <p className="text-sm text-muted max-w-2xl">{enterprise.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => navigate(`/enterprise/${enterprise.id}/dashboard`)}
              className="h-10 px-4 rounded-xl border border-line bg-elevated text-xs font-medium text-ink hover:border-accent cursor-pointer inline-flex items-center gap-1.5"
            >
              <SolarIcon name="buildings-2" size={15} className="text-accent" />
              Open Head Office
            </button>
            {enterprise.type === 'holding_group' && hasPerm('brand.create') && (
              <button
                type="button"
                disabled={enterprise.brandsUsed >= enterprise.maxBrands || enterprise.status !== 'active'}
                title={
                  enterprise.brandsUsed >= enterprise.maxBrands
                    ? 'Brand capacity reached'
                    : enterprise.status !== 'active'
                    ? `Enterprise is ${enterprise.status}`
                    : undefined
                }
                onClick={() => setAddBrandOpen(true)}
                className="h-10 px-4 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
              >
                Initialize Draft brand
              </button>
            )}
          </div>
        </div>

        {/* 6 Tabs */}
        <div className="mt-6 pt-4 border-t border-line flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === t.id ? 'bg-elevated text-ink font-semibold' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-surface border border-line rounded-2xl p-6 space-y-5">
            <h2 className="font-editorial text-2xl text-ink">Enterprise summary</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-muted">Legal Entity</dt>
                <dd className="font-medium text-ink mt-0.5">{enterprise.legalName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Enterprise Type</dt>
                <dd className="font-medium text-ink mt-0.5">
                  {enterprise.legalEntityType || (enterprise.type === 'holding_group' ? 'Holding Group' : 'Private Limited Company (PLC)')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Head Office</dt>
                <dd className="font-medium text-ink mt-0.5">{enterprise.headOfficeName}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Location</dt>
                <dd className="font-medium text-ink mt-0.5">{enterprise.address}, {enterprise.city}</dd>
                {enterprise.relativeLocation && (
                  <dd className="text-xs text-muted mt-0.5">{enterprise.relativeLocation}</dd>
                )}
              </div>
              <div>
                <dt className="text-xs text-muted">Primary Contact</dt>
                <dd className="font-medium text-ink mt-0.5">{enterprise.contactEmail} · {enterprise.contactPhone}</dd>
              </div>
              {enterprise.website && (
                <div>
                  <dt className="text-xs text-muted">Website</dt>
                  <dd className="font-medium text-accent mt-0.5 truncate">
                    <a href={enterprise.website} target="_blank" rel="noreferrer" className="hover:underline">
                      {enterprise.website}
                    </a>
                  </dd>
                </div>
              )}
            </dl>

            {enterprise.socialLinks &&
              Object.values(enterprise.socialLinks).some((v) => typeof v === 'string' && v.trim().length > 0) && (
                <div className="pt-4 border-t border-line space-y-2.5">
                  <h3 className="text-xs font-semibold text-muted uppercase tracking-wider">Social Media Channels</h3>
                  <div className="flex flex-wrap gap-2">
                    {SOCIAL_PLATFORMS.filter((p) => enterprise.socialLinks?.[p.key]?.trim()).map((p) => (
                      <a
                        key={p.key}
                        href={enterprise.socialLinks[p.key]}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-elevated border border-line text-xs font-medium text-ink hover:border-accent transition-colors"
                      >
                        <SolarIcon name="global" size={14} className="text-accent" />
                        <span>{p.label}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
          </div>
          <div className="bg-surface border border-line rounded-2xl p-6 space-y-5">
            <h2 className="font-editorial text-2xl text-ink">Capacity & health</h2>
            {enterprise.type === 'holding_group' ? (
              <CapacityBar used={enterprise.brandsUsed} max={enterprise.maxBrands} unit="primary brands" />
            ) : (
              <CapacityBar used={enterprise.branchesUsed} max={enterprise.maxBranches} unit="branches" />
            )}
            <div className="pt-3 border-t border-line space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Subscription Tier</span>
                <span className="font-medium text-ink">{enterprise.subscriptionPlanName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Billing Health</span>
                <StatusIndicator status={enterprise.subscriptionStatus} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Assigned Administrators</span>
                <span className="font-medium tabular-nums text-ink">{enterprise.adminCount}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'brands' && (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                  <th className="py-3.5 px-6">Brand</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Brand Admin</th>
                  <th className="py-3.5 px-4">{enterprise.type === 'holding_group' ? 'Owned Brands & Links' : 'Branches'}</th>
                  <th className="py-3.5 px-4">Created</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {brands.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => navigate(`/brand/${b.id}/dashboard`)}
                    className="hover:bg-elevated/60 cursor-pointer"
                  >
                    <td className="py-3.5 px-6 font-semibold text-ink">{b.name}</td>
                    <td className="py-3.5 px-4 text-xs text-muted">
                      {b.category}
                      {b.subcategoryName ? ` · ${b.subcategoryName}` : ''}
                    </td>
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
                              subtitle: `Assign a Brand Admin with temporary password for ${b.name}.`,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-warning/10 text-warning font-medium hover:bg-warning/20 cursor-pointer"
                        >
                          Assign Admin
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs tabular-nums text-ink">
                      {enterprise.type === 'holding_group'
                        ? `${b.ownedListingsCount} owned · ${b.linkedBusinessesCount} linked`
                        : `${b.branchesCount} branches`}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateShort(b.createdAt)}</td>
                    <td className="py-3.5 px-6 text-right">
                      <ActionMenu
                        items={[
                          { label: 'View brand workspace', icon: 'eye', onClick: () => navigate(`/brand/${b.id}/dashboard`) },
                          {
                            label: b.hasPublicListing ? 'View public listing' : 'Create public listing',
                            icon: 'shop-2',
                            onClick: () => navigate(b.hasPublicListing ? `/brand/${b.id}/public-listing` : `/brand/${b.id}/public-listing/new`),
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
      )}

      {tab === 'administrators' && (
        <div className="space-y-4">
          {administrators.length === 0 && (
            <div className="p-5 rounded-2xl bg-warning/[0.06] border border-warning/35 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">No Head Office or Brand Administrators Assigned</h3>
                <p className="text-xs text-muted mt-0.5">
                  Assign a Head Office Admin with a one-time temporary password, or open the Head Office to assign admins to specific brands.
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
                    subtitle: `Provision a Head Office Admin with a temporary password for ${enterprise.displayName}.`,
                  })
                }
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                Assign Head Office Admin
              </button>
            </div>
          )}
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3.5 px-6">Administrator</th>
                    <th className="py-3.5 px-4">Role & Scope</th>
                    <th className="py-3.5 px-4">Invitation</th>
                    <th className="py-3.5 px-4">Last active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {administrators.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => setSelectedAdmin(u)}
                      className="hover:bg-elevated/60 cursor-pointer"
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-ink">{u.fullName}</div>
                        <div className="text-xs text-muted">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink">
                        {u.primaryAssignment ? (
                          <RoleIconLabel role={u.primaryAssignment.role} size={14} />
                        ) : (
                          'Unassigned'
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={u.invitationStatus} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted tabular-nums">{formatDateTime(u.lastActiveAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'subscription' && subscription && (
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-line">
            <div>
              <h2 className="font-editorial text-2xl text-ink">{subscription.planName}</h2>
              <p className="text-xs text-muted mt-0.5">
                {subscription.billingCycle === 'annual' ? 'Annual billing' : 'Monthly billing'} · Invoice {subscription.lastInvoiceNumber}
              </p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-semibold tabular-nums text-ink">{formatCurrency(subscription.amountUsd)}</div>
              <StatusIndicator status={subscription.status} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-muted">Renewal Date</span>
              <div className="font-medium text-ink mt-1 tabular-nums">{formatDateShort(subscription.renewalDate)}</div>
            </div>
            <div>
              <span className="text-muted">Brand Entitlement</span>
              <div className="font-medium text-ink mt-1 tabular-nums">
                {subscription.brandsUsed} used / {subscription.maxBrandsConfigured} configured (plan max {subscription.maxBrandsEntitlement})
              </div>
            </div>
            <div>
              <span className="text-muted">Branch Entitlement</span>
              <div className="font-medium text-ink mt-1 tabular-nums">
                {subscription.branchesUsed} used / {subscription.maxBranchesConfigured} configured (plan max {subscription.maxBranchesEntitlement})
              </div>
            </div>
          </div>
          <div className="pt-3 border-t border-line">
            <div className="text-xs font-medium text-muted mb-2">Included Modules</div>
            <div className="text-xs text-ink">{subscription.includedModules.join(' · ')}</div>
          </div>
        </div>
      )}

      {tab === 'documents' && (
        <div className="bg-surface border border-line rounded-2xl overflow-hidden">
          {documents.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">No contracts or documents uploaded for this enterprise yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-elevated text-xs font-medium text-muted">
                    <th className="py-3 px-6">Contract / Document</th>
                    <th className="py-3 px-4">Version</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-6">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {documents.map((doc) => (
                    <tr
                      key={doc.id}
                      onClick={() => setSelectedDoc(doc)}
                      className="hover:bg-elevated/60 cursor-pointer"
                    >
                      <td className="py-3 px-6">
                        <div className="font-medium text-ink">{doc.title}</div>
                        <div className="text-xs font-mono text-muted">{doc.fileName}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-accent">
                        v{doc.version || 1}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted">{doc.category}</td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={doc.contractStatus || 'active'} />
                      </td>
                      <td className="py-3 px-4 text-xs text-muted tabular-nums">{formatBytes(doc.sizeBytes)}</td>
                      <td className="py-3 px-6 text-xs text-muted tabular-nums">{formatDateShort(doc.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
          {activities.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">No recorded enterprise activity yet.</div>
          ) : (
            activities.map((a) => (
              <div key={a.id} className="p-4 px-6 flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="font-medium text-ink">{a.activity}</div>
                  <div className="text-xs text-muted mt-0.5">
                    {a.actorName} · {a.affectedResource}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <StatusIndicator status={a.outcome} />
                  <div className="text-[11px] text-muted tabular-nums mt-0.5">{formatDateTime(a.createdAt)}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Create Draft Brand Modal */}
      <Modal
        open={addBrandOpen}
        onClose={() => setAddBrandOpen(false)}
        title="Initialize Draft primary brand"
        description={`Adding a new primary brand under ${enterprise.displayName} (${enterprise.brandsUsed}/${enterprise.maxBrands} capacity used).`}
        size="sm"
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
              form="add-brand-form"
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              Create Draft brand
            </button>
          </>
        }
      >
        <form id="add-brand-form" onSubmit={handleCreateBrand} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Brand name *</label>
            <input
              required
              value={newBrandName}
              onChange={(e) => setNewBrandName(e.target.value)}
              placeholder="e.g. Horizon Hospitality"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Business category</label>
            <input
              value={newBrandCategory}
              onChange={(e) => setNewBrandCategory(e.target.value)}
              placeholder="e.g. Beverage Production"
              className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">Description</label>
            <textarea
              rows={2}
              value={newBrandDesc}
              onChange={(e) => setNewBrandDesc(e.target.value)}
              className="w-full p-3 rounded-xl bg-elevated border border-line text-sm text-ink"
            />
          </div>
        </form>
      </Modal>

      {/* Administrator Row Detail Modal */}
      <Modal
        open={Boolean(selectedAdmin)}
        onClose={() => setSelectedAdmin(null)}
        title={selectedAdmin?.fullName || 'Administrator'}
        description={selectedAdmin?.email}
        size="sm"
        footer={
          <button
            type="button"
            onClick={() => setSelectedAdmin(null)}
            className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
          >
            Close
          </button>
        }
      >
        {selectedAdmin && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Role</span>
              {selectedAdmin.primaryAssignment ? (
                <RoleIconLabel role={selectedAdmin.primaryAssignment.role} size={14} />
              ) : (
                <span className="text-ink">Unassigned</span>
              )}
            </div>
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Scope</span>
              <span className="font-medium text-ink">{selectedAdmin.primaryAssignment?.scopeName || '—'}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Invitation Status</span>
              <StatusIndicator status={selectedAdmin.invitationStatus} />
            </div>
            <div className="flex justify-between py-2">
              <span className="text-muted">Last Active</span>
              <span className="text-ink tabular-nums">{formatDateTime(selectedAdmin.lastActiveAt)}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Document Row Detail Modal */}
      <Modal
        open={Boolean(selectedDoc)}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc?.title || 'Contract Document'}
        description={selectedDoc?.fileName}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setSelectedDoc(null);
                navigate('/platform/documents');
              }}
              className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium cursor-pointer"
            >
              Open Contract Vault
            </button>
            <button
              type="button"
              onClick={() => setSelectedDoc(null)}
              className="px-4 py-2 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
            >
              Close
            </button>
          </>
        }
      >
        {selectedDoc && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Version</span>
              <span className="font-mono font-semibold text-accent">Version {selectedDoc.version || 1}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Category</span>
              <span className="text-ink">{selectedDoc.category}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Status</span>
              <StatusIndicator status={selectedDoc.contractStatus || 'active'} />
            </div>
            <div className="flex justify-between py-2 border-b border-line">
              <span className="text-muted">Uploaded By</span>
              <span className="text-ink">{selectedDoc.uploadedByName}</span>
            </div>
            {selectedDoc.expiryDate && (
              <div className="flex justify-between py-2 border-b border-line">
                <span className="text-muted">Expiry Date</span>
                <span className="text-ink tabular-nums">{formatDateShort(selectedDoc.expiryDate)}</span>
              </div>
            )}
            <p className="text-muted leading-relaxed pt-1">{selectedDoc.contentPreview || 'Verified enterprise contract record.'}</p>
          </div>
        )}
      </Modal>

      <AssignManagerModal
        target={assignTarget}
        existingAdmins={administrators}
        onClose={() => setAssignTarget(null)}
      />
    </div>
  );
};
