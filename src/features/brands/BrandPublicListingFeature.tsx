import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../app/providers/AppContext';
import { apiRequest, ApiError } from '../../services/api';
import {
  EditorialCover,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  StatusIndicator,
} from '../../components/ui/Primitives';
import { SolarIcon } from '../../components/ui/SolarIcon';
import { LocationPickerWithMap } from '../../components/ui/LocationPickerWithMap';
import type {
  BrandPublicListing,
  EnterpriseSocialLinks,
  FeaturedServiceItem,
  PublicListingHour,
  UserProfile,
} from '../../types/domain';

interface PublicListingPayload {
  brand: {
    id: string;
    name: string;
    category: string;
    description: string;
    website: string;
    contactEmail: string;
    contactPhone: string;
    coverImage: string | null;
    assignedAdminId: string | null;
    enterpriseId: string;
    enterpriseName: string;
    enterpriseCity: string;
    enterpriseCountry: string;
    enterpriseAddress: string;
    enterpriseRelativeLocation: string;
    enterpriseLatitude: number | null;
    enterpriseLongitude: number | null;
    enterpriseSocialLinks: EnterpriseSocialLinks;
  };
  publicListing: BrandPublicListing | null;
  availableManagers: UserProfile[];
}

const DEFAULT_HOURS: PublicListingHour[] = [
  { day: 'Monday', isOpen: true, openTime: '08:00', closeTime: '22:00', notes: '' },
  { day: 'Tuesday', isOpen: true, openTime: '08:00', closeTime: '22:00', notes: '' },
  { day: 'Wednesday', isOpen: true, openTime: '08:00', closeTime: '22:00', notes: '' },
  { day: 'Thursday', isOpen: true, openTime: '08:00', closeTime: '22:00', notes: '' },
  { day: 'Friday', isOpen: true, openTime: '08:00', closeTime: '23:00', notes: '' },
  { day: 'Saturday', isOpen: true, openTime: '09:00', closeTime: '23:00', notes: '' },
  { day: 'Sunday', isOpen: true, openTime: '09:00', closeTime: '21:00', notes: '' },
];

const PRESET_AMENITIES = [
  'Free High-Speed Wi-Fi',
  '24/7 Concierge',
  'Valet Parking',
  'Airport Shuttle',
  'Wheelchair Accessible',
  'Private Lounge / VIP',
  'Spa & Wellness',
  'Conference & Events',
  'Fine Dining Partner',
  'Outdoor Terrace',
  'Security & CCTV',
  'Card & Mobile Payments',
];

const SOCIAL_FIELDS: Array<{ key: keyof EnterpriseSocialLinks; label: string; placeholder: string }> = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourbrand' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://facebook.com/yourbrand' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/company/yourbrand' },
  { key: 'x', label: 'X (Twitter)', placeholder: 'https://x.com/yourbrand' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://tiktok.com/@yourbrand' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourbrand' },
];

function generateTempPw(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `MRD-${seg(4)}-${seg(4)}`;
}

// ============================================================
// FULL-PAGE: CREATE / EDIT BRAND PUBLIC LISTING WIZARD
// ============================================================

/**
 * 7-step full-page wizard for creating or editing a brand's customer-facing public listing,
 * capturing basic info & map location, social links, manager assignment, hours, amenities,
 * featured services, media, and final review before publishing.
 */
export const CreatePublicListingPage: React.FC<{ brandId: string; editMode?: boolean }> = ({
  brandId,
  editMode = false,
}) => {
  const { navigate, pushToast, bumpDataVersion } = useApp();
  const [data, setData] = useState<PublicListingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [returnToReview, setReturnToReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Step 1: Basic Info & Location
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [relativeLocation, setRelativeLocation] = useState('');
  const [latitude, setLatitude] = useState<number | null>(9.0192);
  const [longitude, setLongitude] = useState<number | null>(38.7618);

  // Step 2: Social Media
  const [socialLinks, setSocialLinks] = useState<EnterpriseSocialLinks>({});

  // Step 3: Brand Manager Assignment
  const [managerMode, setManagerMode] = useState<'existing' | 'new' | 'later'>('existing');
  const [managerId, setManagerId] = useState<string>('');
  const [newMgrName, setNewMgrName] = useState('');
  const [newMgrEmail, setNewMgrEmail] = useState('');
  const [newMgrPhone, setNewMgrPhone] = useState('+251 91 100 0000');
  const [newMgrTempPw, setNewMgrTempPw] = useState(() => generateTempPw());

  // Step 4: Opening / Closing Hours
  const [openingHours, setOpeningHours] = useState<PublicListingHour[]>(DEFAULT_HOURS);

  // Step 5: Amenities & Featured Services
  const [amenities, setAmenities] = useState<string[]>(['Free High-Speed Wi-Fi', '24/7 Concierge', 'Valet Parking']);
  const [customAmenity, setCustomAmenity] = useState('');
  const [featuredServices, setFeaturedServices] = useState<FeaturedServiceItem[]>([
    { id: 'fs-init-1', title: '', description: '', priceLabel: '', badge: 'Featured' },
  ]);

  // Step 6: Images & Media
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [videoUrl, setVideoUrl] = useState('');

  // Result if new manager temp password was issued
  const [issuedTempCred, setIssuedTempCred] = useState<{
    email: string;
    name: string;
    password: string;
  } | null>(null);
  const [copiedPw, setCopiedPw] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<PublicListingPayload>(`/brands/${brandId}/public-listing`)
      .then((res) => {
        setData(res);
        const pub = res.publicListing;
        const b = res.brand;
        if (pub) {
          setTitle(pub.title);
          setTagline(pub.tagline);
          setCategory(pub.category);
          setDescription(pub.description);
          setContactEmail(pub.contactEmail);
          setContactPhone(pub.contactPhone);
          setWebsite(pub.website);
          setLocation(pub.location);
          setRelativeLocation(pub.relativeLocation);
          setLatitude(pub.latitude);
          setLongitude(pub.longitude);
          setSocialLinks(pub.socialLinks || {});
          setManagerId(pub.managerId || b.assignedAdminId || '');
          setManagerMode(pub.managerId || b.assignedAdminId ? 'existing' : 'later');
          setOpeningHours(pub.openingHours.length ? pub.openingHours : DEFAULT_HOURS);
          setAmenities(pub.amenities);
          setFeaturedServices(
            pub.featuredServices.length
              ? pub.featuredServices
              : [{ id: 'fs-init-1', title: '', description: '', priceLabel: '', badge: 'Featured' }]
          );
          setCoverImage(pub.coverImage);
          setGalleryImages(pub.galleryImages);
          setVideoUrl(pub.videoUrl);
        } else {
          setTitle(b.name);
          setTagline(`Official public showcase for ${b.name}`);
          setCategory(b.category);
          setDescription(b.description);
          setContactEmail(b.contactEmail);
          setContactPhone(b.contactPhone);
          setWebsite(b.website);
          setLocation(b.enterpriseAddress ? `${b.enterpriseAddress}, ${b.enterpriseCity}` : `${b.enterpriseCity}, ${b.enterpriseCountry}`);
          setRelativeLocation(b.enterpriseRelativeLocation || '');
          setLatitude(b.enterpriseLatitude ?? 9.0192);
          setLongitude(b.enterpriseLongitude ?? 38.7618);
          setSocialLinks(b.enterpriseSocialLinks || {});
          setManagerId(b.assignedAdminId || res.availableManagers[0]?.id || '');
          setManagerMode(b.assignedAdminId || res.availableManagers[0]?.id ? 'existing' : 'new');
          setCoverImage(b.coverImage);
        }
      })
      .catch((err) => setError(err?.message || 'Unable to load brand public listing configuration.'))
      .finally(() => setLoading(false));
  }, [brandId]);

  if (loading) return <SkeletonRows rows={6} />;
  if (!data) return <ErrorBanner message={error || 'Brand not found.'} />;

  const { brand, availableManagers } = data;
  const stepLabels = [
    'Basic Info & Map',
    'Social Media',
    'Brand Manager',
    'Opening Hours',
    'Amenities & Featured',
    'Images & Media',
    'Review & Publish',
  ];

  const handleImageUpload = (file: File | null, target: 'cover' | 'gallery') => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError('Image must be smaller than 3 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'cover') setCoverImage(reader.result);
        else setGalleryImages((prev) => [...prev, reader.result as string]);
      }
    };
    reader.readAsDataURL(file);
  };

  const validateStep = (s: number): boolean => {
    setError(null);
    if (s === 1) {
      if (!title.trim() || !category.trim() || !location.trim() || !contactEmail.includes('@')) {
        setError('Please complete the listing title, category, location, and valid contact email.');
        return false;
      }
    }
    if (s === 3 && managerMode === 'new') {
      if (!newMgrName.trim() || !newMgrEmail.includes('@') || newMgrTempPw.trim().length < 8) {
        setError('Please provide the new manager’s full name, valid email, and an 8+ character temporary password.');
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

  const jumpToEdit = (targetStep: number) => {
    setError(null);
    setReturnToReview(true);
    setStep(targetStep);
  };

  const handlePublish = async (targetStatus: 'published' | 'draft') => {
    setError(null);
    setSubmitting(true);
    try {
      const cleanedFeatured = featuredServices.filter((f) => f.title.trim().length > 0);
      const res = await apiRequest<{ publicListing: BrandPublicListing; temporaryCredential: string | null }>(
        `/brands/${brandId}/public-listing`,
        {
          method: 'PUT',
          body: {
            title: title.trim(),
            tagline: tagline.trim(),
            category: category.trim(),
            description: description.trim(),
            location: location.trim(),
            relativeLocation: relativeLocation.trim(),
            latitude,
            longitude,
            contactEmail: contactEmail.trim(),
            contactPhone: contactPhone.trim(),
            website: website.trim(),
            socialLinks,
            managerId: managerMode === 'existing' ? managerId || null : null,
            ...(managerMode === 'new'
              ? {
                  newManager: {
                    fullName: newMgrName.trim(),
                    email: newMgrEmail.trim(),
                    phone: newMgrPhone.trim(),
                    temporaryPassword: newMgrTempPw.trim(),
                  },
                }
              : {}),
            openingHours,
            amenities,
            featuredServices: cleanedFeatured,
            coverImage,
            galleryImages,
            videoUrl: videoUrl.trim(),
            status: targetStatus,
          },
        }
      );

      bumpDataVersion();
      pushToast(
        'success',
        targetStatus === 'published' ? 'Public listing published!' : 'Public listing draft saved',
        `${res.publicListing.title} is ready.`
      );
      if (res.temporaryCredential) {
        setIssuedTempCred({
          name: newMgrName.trim(),
          email: newMgrEmail.trim(),
          password: res.temporaryCredential,
        });
      } else {
        navigate(`/brand/${brandId}/public-listing`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save public listing right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedManagerName =
    managerMode === 'new'
      ? `${newMgrName} (${newMgrEmail})`
      : managerMode === 'existing'
      ? availableManagers.find((m) => m.id === managerId)?.fullName || 'Unassigned'
      : 'Assign later';

  if (issuedTempCred) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <PageHeader
          kicker={brand.name}
          title="Public Listing Published"
          subtitle="Deliver the temporary onboarding password to the assigned brand manager, then view your live public listing."
        />
        <div className="bg-surface border border-line rounded-2xl p-6 space-y-5">
          <div className="p-4 rounded-xl bg-success/10 border border-success/30 text-success text-xs flex items-center gap-2.5">
            <SolarIcon name="check-circle" active size={18} />
            <span>
              Public listing for <strong>{title}</strong> is live and <strong>{issuedTempCred.name}</strong> has been assigned as manager.
            </span>
          </div>
          <div className="p-4 rounded-xl bg-elevated border border-accent/40 space-y-2.5">
            <div className="text-xs font-semibold text-ink">One-Time Temporary Password for {issuedTempCred.email}</div>
            <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-surface border border-line font-mono text-sm text-ink">
              <span>{issuedTempCred.password}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(issuedTempCred.password);
                  setCopiedPw(true);
                }}
                className="px-3 py-1 rounded-lg bg-elevated border border-line text-xs font-sans font-medium cursor-pointer"
              >
                {copiedPw ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate(`/brand/${brandId}/public-listing`)}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              View Public Listing Page →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <button
          type="button"
          onClick={() => navigate(`/brand/${brandId}/dashboard`)}
          className="inline-flex items-center gap-1.5 hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to {brand.name} Workspace
        </button>
        {data.publicListing && (
          <button
            type="button"
            onClick={() => navigate(`/brand/${brandId}/public-listing`)}
            className="text-accent font-medium hover:underline cursor-pointer"
          >
            View Live Public Listing →
          </button>
        )}
      </div>

      <PageHeader
        kicker={`${brand.name} · Public Listing Builder`}
        title={editMode ? `Edit ${brand.name} Public Listing` : `Create Public Listing for ${brand.name}`}
        subtitle={`Step ${step} of 7 · ${stepLabels[step - 1]}`}
      />

      {/* 7-step progress bar */}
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
                if (isDone || step === 7) {
                  if (step === 7 && sNum < 7) setReturnToReview(true);
                  setStep(sNum);
                }
              }}
              className={`text-left space-y-1.5 ${isDone || step === 7 ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className={`h-1.5 rounded-full ${isCurrent || isDone ? 'bg-accent' : 'bg-line'}`} />
              <div className={`text-[10px] truncate hidden sm:block ${isCurrent ? 'text-ink font-semibold' : 'text-muted'}`}>
                {sNum}. {lbl}
              </div>
            </button>
          );
        })}
      </div>

      {returnToReview && step < 7 && (
        <div className="p-3.5 rounded-xl bg-accent/[0.06] border border-accent/30 flex items-center justify-between gap-3 text-xs">
          <span className="text-ink font-medium">Editing {stepLabels[step - 1]} from Review & Publish</span>
          <button
            type="button"
            onClick={handleNext}
            className="font-semibold text-accent hover:underline cursor-pointer"
          >
            Save & return to Review →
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
            <h2 className="font-editorial text-2xl text-ink">1. Basic Information & Precise Location</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Public Listing Title *</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Category *</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">Tagline / Headline</label>
                <input
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Short memorable highlight for customers..."
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact Email *</label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Contact Phone *</label>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">Official Website</label>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink mb-1">About / Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                />
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-line">
                <LocationPickerWithMap
                  label="Location & Area Pin *"
                  value={{
                    address: location,
                    city: brand.enterpriseCity,
                    country: brand.enterpriseCountry,
                    relativeLocation,
                    latitude,
                    longitude,
                  }}
                  onChange={(loc) => {
                    setLocation(loc.address);
                    setRelativeLocation(loc.relativeLocation);
                    setLatitude(loc.latitude);
                    setLongitude(loc.longitude);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="font-editorial text-2xl text-ink">2. Social Media Channels</h2>
            <p className="text-xs text-muted">Connect public social profiles displayed on your brand’s public listing page.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {SOCIAL_FIELDS.map((sf) => (
                <div key={sf.key}>
                  <label className="block text-xs font-medium text-ink mb-1">{sf.label}</label>
                  <input
                    type="url"
                    value={socialLinks[sf.key] || ''}
                    onChange={(e) => setSocialLinks((prev) => ({ ...prev, [sf.key]: e.target.value }))}
                    placeholder={sf.placeholder}
                    className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="font-editorial text-2xl text-ink">3. Assign Brand Manager</h2>
            <p className="text-xs text-muted">
              Choose who manages this brand’s public presence, or provision a new manager with a temporary password.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'existing' as const, label: 'Select Existing Manager', desc: `${availableManagers.length} available` },
                { id: 'new' as const, label: 'New Manager + Temp Password', desc: 'Create & assign now' },
                { id: 'later' as const, label: 'Assign Later', desc: 'Leave unassigned for now' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setManagerMode(opt.id)}
                  className={`p-4 rounded-xl border text-left cursor-pointer ${
                    managerMode === opt.id ? 'border-accent bg-accent/[0.06]' : 'border-line bg-elevated'
                  }`}
                >
                  <div className="text-xs font-semibold text-ink">{opt.label}</div>
                  <div className="text-[11px] text-muted mt-1">{opt.desc}</div>
                </button>
              ))}
            </div>

            {managerMode === 'existing' && (
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Brand Manager</label>
                <select
                  value={managerId}
                  onChange={(e) => setManagerId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl bg-elevated border border-line text-sm text-ink"
                >
                  <option value="">Select a manager...</option>
                  {availableManagers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.email})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {managerMode === 'new' && (
              <div className="p-4 rounded-xl bg-elevated border border-line grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Full Name *</label>
                  <input
                    value={newMgrName}
                    onChange={(e) => setNewMgrName(e.target.value)}
                    placeholder="e.g. Mekdes Alemu"
                    className="w-full h-10 px-3 rounded-xl bg-surface border border-line text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Work Email *</label>
                  <input
                    type="email"
                    value={newMgrEmail}
                    onChange={(e) => setNewMgrEmail(e.target.value)}
                    placeholder="manager@brand.demo.enterprise.local"
                    className="w-full h-10 px-3 rounded-xl bg-surface border border-line text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Phone</label>
                  <input
                    value={newMgrPhone}
                    onChange={(e) => setNewMgrPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-surface border border-line text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">Temporary Password *</label>
                  <div className="flex gap-2">
                    <input
                      value={newMgrTempPw}
                      onChange={(e) => setNewMgrTempPw(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-xl bg-surface border border-line text-sm font-mono text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => setNewMgrTempPw(generateTempPw())}
                      className="px-3 h-10 rounded-xl border border-line bg-surface text-xs font-medium hover:border-accent cursor-pointer"
                    >
                      New
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-editorial text-2xl text-ink">4. Opening & Closing Hours</h2>
                <p className="text-xs text-muted mt-0.5">Configure daily service schedules shown to visitors.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setOpeningHours((prev) =>
                      prev.map((h) => ({ ...h, isOpen: true, openTime: '00:00', closeTime: '23:59', notes: 'Open 24 Hours' }))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium hover:border-accent cursor-pointer"
                >
                  Set 24/7
                </button>
                <button
                  type="button"
                  onClick={() => setOpeningHours(DEFAULT_HOURS)}
                  className="px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium hover:border-accent cursor-pointer"
                >
                  Standard Hours
                </button>
              </div>
            </div>

            <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
              {openingHours.map((row, idx) => (
                <div key={row.day} className="p-3 bg-elevated/40 flex flex-wrap items-center gap-3 text-xs">
                  <div className="w-24 font-semibold text-ink">{row.day}</div>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer w-20">
                    <input
                      type="checkbox"
                      checked={row.isOpen}
                      onChange={(e) =>
                        setOpeningHours((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, isOpen: e.target.checked } : it))
                        )
                      }
                      className="accent-[#D65D38]"
                    />
                    <span className={row.isOpen ? 'text-success font-medium' : 'text-muted'}>
                      {row.isOpen ? 'Open' : 'Closed'}
                    </span>
                  </label>
                  {row.isOpen && (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={row.openTime}
                        onChange={(e) =>
                          setOpeningHours((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, openTime: e.target.value } : it))
                          )
                        }
                        className="h-8 px-2 rounded-lg bg-surface border border-line text-ink"
                      />
                      <span className="text-muted">to</span>
                      <input
                        type="time"
                        value={row.closeTime}
                        onChange={(e) =>
                          setOpeningHours((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, closeTime: e.target.value } : it))
                          )
                        }
                        className="h-8 px-2 rounded-lg bg-surface border border-line text-ink"
                      />
                    </div>
                  )}
                  <input
                    value={row.notes || ''}
                    onChange={(e) =>
                      setOpeningHours((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, notes: e.target.value } : it))
                      )
                    }
                    placeholder="Optional note (e.g. Weekend Brunch)"
                    className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg bg-surface border border-line text-ink"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-6">
            <div>
              <h2 className="font-editorial text-2xl text-ink">5. Amenities, Services & Featured Services</h2>
              <p className="text-xs text-muted mt-0.5">Select brand amenities and highlight your flagship customer offerings.</p>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-semibold text-ink">Amenities & Services</label>
              <div className="flex flex-wrap gap-2">
                {PRESET_AMENITIES.map((am) => {
                  const active = amenities.includes(am);
                  return (
                    <button
                      key={am}
                      type="button"
                      onClick={() =>
                        setAmenities((prev) => (prev.includes(am) ? prev.filter((x) => x !== am) : [...prev, am]))
                      }
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                        active ? 'border-accent bg-accent/10 text-ink' : 'border-line bg-elevated text-muted hover:text-ink'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {am}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 max-w-md">
                <input
                  value={customAmenity}
                  onChange={(e) => setCustomAmenity(e.target.value)}
                  placeholder="Add custom amenity or service..."
                  className="flex-1 h-9 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customAmenity.trim() && !amenities.includes(customAmenity.trim())) {
                      setAmenities((prev) => [...prev, customAmenity.trim()]);
                      setCustomAmenity('');
                    }
                  }}
                  className="px-3.5 h-9 rounded-xl bg-surface border border-line text-xs font-medium hover:border-accent cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-line space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink">Featured Services ({featuredServices.length})</label>
                <button
                  type="button"
                  onClick={() =>
                    setFeaturedServices((prev) => [
                      ...prev,
                      { id: `fs-${Date.now()}`, title: '', description: '', priceLabel: '', badge: 'Signature' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  <SolarIcon name="add-circle" size={15} />
                  Add Featured Service
                </button>
              </div>
              <div className="space-y-3">
                {featuredServices.map((fs, idx) => (
                  <div key={fs.id} className="p-4 rounded-xl bg-elevated border border-line space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Featured Service #{idx + 1}
                      </span>
                      {featuredServices.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setFeaturedServices((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs text-danger hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        value={fs.title}
                        onChange={(e) =>
                          setFeaturedServices((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, title: e.target.value } : it))
                          )
                        }
                        placeholder="Service title (e.g. Executive Suite Stay)"
                        className="h-9 px-3 rounded-lg bg-surface border border-line text-xs text-ink"
                      />
                      <input
                        value={fs.priceLabel || ''}
                        onChange={(e) =>
                          setFeaturedServices((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, priceLabel: e.target.value } : it))
                          )
                        }
                        placeholder="Rate / Price (e.g. From $180)"
                        className="h-9 px-3 rounded-lg bg-surface border border-line text-xs text-ink"
                      />
                      <input
                        value={fs.badge || ''}
                        onChange={(e) =>
                          setFeaturedServices((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, badge: e.target.value } : it))
                          )
                        }
                        placeholder="Badge (e.g. Signature, VIP)"
                        className="h-9 px-3 rounded-lg bg-surface border border-line text-xs text-ink"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={fs.description}
                      onChange={(e) =>
                        setFeaturedServices((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it))
                        )
                      }
                      placeholder="Describe what makes this featured service special..."
                      className="w-full p-2.5 rounded-lg bg-surface border border-line text-xs text-ink"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-6">
            <h2 className="font-editorial text-2xl text-ink">6. Images & Media</h2>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-ink">Cover Image</label>
              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-elevated border border-dashed border-line">
                <div className="w-36 h-24 rounded-xl bg-surface border border-line overflow-hidden shrink-0 flex items-center justify-center">
                  {coverImage ? (
                    <img src={coverImage} alt="Cover" className="w-full h-full object-cover" />
                  ) : (
                    <SolarIcon name="gallery-add" size={26} className="text-muted" />
                  )}
                </div>
                <div className="flex-1 text-xs text-muted space-y-2">
                  <p>Upload a hero cover image for your public listing header.</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer">
                      Upload Cover Image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e.target.files?.[0] || null, 'cover')}
                      />
                    </label>
                    {coverImage && (
                      <button
                        type="button"
                        onClick={() => setCoverImage(null)}
                        className="px-3 py-1.5 rounded-lg border border-danger/30 text-danger text-xs cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink">Media Gallery ({galleryImages.length} photos)</label>
                <label className="px-3 py-1.5 rounded-lg bg-elevated border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer">
                  + Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e.target.files?.[0] || null, 'gallery')}
                  />
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  value={galleryUrlInput}
                  onChange={(e) => setGalleryUrlInput(e.target.value)}
                  placeholder="Or paste an image URL..."
                  className="flex-1 h-9 px-3 rounded-xl bg-elevated border border-line text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (galleryUrlInput.trim()) {
                      setGalleryImages((prev) => [...prev, galleryUrlInput.trim()]);
                      setGalleryUrlInput('');
                    }
                  }}
                  className="px-3.5 h-9 rounded-xl bg-surface border border-line text-xs font-medium hover:border-accent cursor-pointer"
                >
                  Add URL
                </button>
              </div>

              {galleryImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {galleryImages.map((img, i) => (
                    <div key={i} className="relative rounded-xl overflow-hidden border border-line h-24 group">
                      <img src={img} alt={`Gallery ${i + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setGalleryImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1">Promo Video / Virtual Tour URL (Optional)</label>
              <input
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=... or virtual tour link"
                className="w-full h-11 px-3.5 rounded-xl bg-elevated border border-line text-sm text-ink"
              />
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-editorial text-2xl text-ink">7. Review & Publish Public Listing</h2>
              <p className="text-xs text-muted mt-0.5">
                Verify every section below before publishing. Click Edit on any block to refine details.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-line">
                <span className="font-semibold text-ink">1. Basic Info & Location</span>
                <button type="button" onClick={() => jumpToEdit(1)} className="text-accent font-medium hover:underline cursor-pointer">
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div><span className="text-muted block">Title</span><strong className="text-ink">{title}</strong></div>
                <div><span className="text-muted block">Category</span><span className="text-ink">{category}</span></div>
                <div className="sm:col-span-2"><span className="text-muted block">Location</span><span className="text-ink">{location}</span></div>
                {relativeLocation && (
                  <div className="sm:col-span-2"><span className="text-muted block">Relative Location</span><span className="text-ink">{relativeLocation}</span></div>
                )}
                <div><span className="text-muted block">Contact</span><span className="text-ink">{contactEmail} · {contactPhone}</span></div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-line">
                <span className="font-semibold text-ink">2. Social Media & 3. Brand Manager</span>
                <div className="flex gap-3">
                  <button type="button" onClick={() => jumpToEdit(2)} className="text-accent font-medium hover:underline cursor-pointer">
                    Edit Social
                  </button>
                  <button type="button" onClick={() => jumpToEdit(3)} className="text-accent font-medium hover:underline cursor-pointer">
                    Edit Manager
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="text-muted block">Social Channels</span>
                  <span className="text-ink">
                    {Object.entries(socialLinks).filter(([, v]) => v?.trim()).length} configured
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Assigned Manager</span>
                  <strong className="text-ink">{selectedManagerName}</strong>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-elevated border border-line space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-line">
                <span className="font-semibold text-ink">4. Hours, 5. Amenities & Featured Services, 6. Media</span>
                <div className="flex gap-3">
                  <button type="button" onClick={() => jumpToEdit(4)} className="text-accent font-medium hover:underline cursor-pointer">
                    Edit Hours
                  </button>
                  <button type="button" onClick={() => jumpToEdit(5)} className="text-accent font-medium hover:underline cursor-pointer">
                    Edit Services
                  </button>
                  <button type="button" onClick={() => jumpToEdit(6)} className="text-accent font-medium hover:underline cursor-pointer">
                    Edit Media
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <span className="text-muted block">Opening Hours</span>
                  <span className="text-ink">{openingHours.filter((h) => h.isOpen).length} days open</span>
                </div>
                <div>
                  <span className="text-muted block">Amenities & Featured</span>
                  <span className="text-ink">
                    {amenities.length} amenities · {featuredServices.filter((f) => f.title.trim()).length} featured
                  </span>
                </div>
                <div>
                  <span className="text-muted block">Media</span>
                  <span className="text-ink">
                    {coverImage ? 'Cover set' : 'No cover'} · {galleryImages.length} gallery photos
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (step > 1) {
                setReturnToReview(false);
                setStep((s) => s - 1);
              } else {
                navigate(`/brand/${brandId}/dashboard`);
              }
            }}
            className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
          >
            {step === 1 ? 'Cancel' : 'Previous'}
          </button>

          {step < 7 ? (
            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              {returnToReview ? 'Save & Return to Review' : 'Continue'}
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePublish('draft')}
                className="px-4 py-2.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePublish('published')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                <SolarIcon name="check-circle" active size={16} />
                {submitting ? 'Publishing...' : 'Publish Public Listing'}
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

// ============================================================
// FULL-PAGE: VIEW BRAND PUBLIC LISTING
// ============================================================

/** Dedicated full-page public listing showcase for a brand. */
export const BrandPublicListingPage: React.FC<{ brandId: string }> = ({ brandId }) => {
  const { navigate, hasPerm, dataVersion, pushToast, bumpDataVersion } = useApp();
  const [data, setData] = useState<PublicListingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingHours, setEditingHours] = useState(false);
  const [draftHours, setDraftHours] = useState<PublicListingHour[]>([]);
  const [savingHours, setSavingHours] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<PublicListingPayload>(`/brands/${brandId}/public-listing`)
      .then((res) => {
        setData(res);
        setDraftHours(
          res.publicListing?.openingHours?.length ? res.publicListing.openingHours : DEFAULT_HOURS
        );
      })
      .catch((err) => setError(err?.message || 'Unable to load public listing.'))
      .finally(() => setLoading(false));
  }, [brandId, dataVersion]);

  if (loading) return <SkeletonRows rows={6} />;
  if (error || !data) return <ErrorBanner message={error || 'Unable to load public listing.'} />;

  const { brand, publicListing } = data;

  if (!publicListing) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => navigate(`/brand/${brandId}/dashboard`)}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to {brand.name}
        </button>
        <EmptyState
          icon="shop-2"
          title={`No Public Listing Created for ${brand.name}`}
          description="Create a rich public-facing brand listing with opening hours, amenities, featured services, area map, and media gallery."
          action={
            hasPerm('brand.update') ? (
              <button
                type="button"
                onClick={() => navigate(`/brand/${brandId}/public-listing/new`)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
              >
                <SolarIcon name="add-circle" active size={16} />
                Create Public Listing
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const socialEntries = SOCIAL_FIELDS.filter((s) => publicListing.socialLinks?.[s.key]?.trim());

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/brand/${brandId}/dashboard`)}
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-accent cursor-pointer"
        >
          <SolarIcon name="arrow-left" size={14} />
          Back to {brand.name} Workspace
        </button>
        <div className="flex items-center gap-2">
          <StatusIndicator status={publicListing.status} />
          {hasPerm('brand.update') && (
            <button
              type="button"
              onClick={() => navigate(`/brand/${brandId}/public-listing/edit`)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover cursor-pointer"
            >
              <SolarIcon name="pen-new-square" size={15} />
              Edit Public Listing
            </button>
          )}
        </div>
      </div>

      {/* Hero Banner */}
      <div className="bg-surface border border-line rounded-3xl overflow-hidden">
        <EditorialCover
          src={publicListing.coverImage}
          alt={publicListing.title}
          fallbackTitle={publicListing.title}
          className="h-72 rounded-none"
        />
        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted">
            <span className="px-2.5 py-1 rounded-full bg-accent/10 text-accent font-semibold">
              {publicListing.category}
            </span>
            <span>·</span>
            <span>{publicListing.enterpriseName}</span>
            {publicListing.managerName && (
              <>
                <span>·</span>
                <span>Managed by <strong className="text-ink">{publicListing.managerName}</strong></span>
              </>
            )}
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl text-ink">{publicListing.title}</h1>
          {publicListing.tagline && <p className="text-base text-muted">{publicListing.tagline}</p>}
          <p className="text-sm text-ink/90 leading-relaxed max-w-3xl">{publicListing.description}</p>
        </div>
      </div>

      {/* Featured Services */}
      {publicListing.featuredServices.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-3xl text-ink">Featured Services</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {publicListing.featuredServices.map((fs) => (
              <div key={fs.id} className="p-5 rounded-2xl bg-surface border border-line space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  {fs.badge && (
                    <span className="px-2.5 py-0.5 rounded-full bg-accent/10 text-accent text-[11px] font-semibold">
                      {fs.badge}
                    </span>
                  )}
                  {fs.priceLabel && (
                    <span className="text-xs font-semibold text-ink tabular-nums ml-auto">{fs.priceLabel}</span>
                  )}
                </div>
                <h3 className="font-editorial text-2xl text-ink">{fs.title}</h3>
                <p className="text-xs text-muted leading-relaxed">{fs.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Location & Opening Hours */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 space-y-4">
          <h2 className="font-editorial text-2xl text-ink">Location & Contact</h2>
          <div className="space-y-2 text-xs">
            <div className="flex items-start gap-2.5">
              <SolarIcon name="map-point" active size={16} className="text-accent shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink">{publicListing.location}</div>
                {publicListing.relativeLocation && (
                  <div className="text-muted mt-0.5">{publicListing.relativeLocation}</div>
                )}
                {publicListing.latitude && publicListing.longitude && (
                  <div className="font-mono text-[11px] text-muted mt-1">
                    Coordinates: {publicListing.latitude.toFixed(4)}° N, {publicListing.longitude.toFixed(4)}° E
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <SolarIcon name="letter" size={16} className="text-accent shrink-0" />
              <span className="text-ink">{publicListing.contactEmail}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <SolarIcon name="phone" size={16} className="text-accent shrink-0" />
              <span className="text-ink">{publicListing.contactPhone}</span>
            </div>
            {publicListing.website && (
              <div className="flex items-center gap-2.5">
                <SolarIcon name="global" size={16} className="text-accent shrink-0" />
                <a href={publicListing.website} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                  {publicListing.website}
                </a>
              </div>
            )}
          </div>

          {socialEntries.length > 0 && (
            <div className="pt-4 border-t border-line space-y-2">
              <div className="text-xs font-semibold text-muted uppercase tracking-wider">Social Media</div>
              <div className="flex flex-wrap gap-2">
                {socialEntries.map((s) => (
                  <a
                    key={s.key}
                    href={publicListing.socialLinks[s.key]}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-elevated border border-line text-xs font-medium text-ink hover:border-accent"
                  >
                    {s.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-editorial text-2xl text-ink">Opening & Closing Hours</h2>
            {hasPerm('brand.update') && !editingHours && (
              <button
                type="button"
                onClick={() => {
                  setDraftHours(
                    publicListing.openingHours.length ? publicListing.openingHours : DEFAULT_HOURS
                  );
                  setEditingHours(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-elevated text-xs font-medium text-ink hover:border-accent cursor-pointer"
              >
                <SolarIcon name="pen-new-square" size={14} />
                Edit Hours
              </button>
            )}
          </div>

          {editingHours && hasPerm('brand.update') ? (
            <div className="space-y-3">
              <div className="space-y-2">
                {draftHours.map((h, idx) => (
                  <div
                    key={h.day}
                    className="p-2.5 rounded-xl bg-elevated border border-line flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-ink w-20">{h.day}</span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={h.isOpen}
                          onChange={(e) =>
                            setDraftHours((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, isOpen: e.target.checked } : row))
                            )
                          }
                          className="w-3.5 h-3.5 accent-[#D65D38]"
                        />
                        <span>{h.isOpen ? 'Open' : 'Closed'}</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        disabled={!h.isOpen}
                        value={h.openTime}
                        onChange={(e) =>
                          setDraftHours((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, openTime: e.target.value } : row))
                          )
                        }
                        className="h-8 px-2 rounded-lg bg-surface border border-line font-mono text-xs text-ink disabled:opacity-45"
                      />
                      <span className="text-muted">–</span>
                      <input
                        type="time"
                        disabled={!h.isOpen}
                        value={h.closeTime}
                        onChange={(e) =>
                          setDraftHours((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, closeTime: e.target.value } : row))
                          )
                        }
                        className="h-8 px-2 rounded-lg bg-surface border border-line font-mono text-xs text-ink disabled:opacity-45"
                      />
                    </div>
                    <input
                      type="text"
                      value={h.notes || ''}
                      onChange={(e) =>
                        setDraftHours((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, notes: e.target.value } : row))
                        )
                      }
                      placeholder="Service note..."
                      className="w-full sm:w-auto flex-1 h-8 px-2.5 rounded-lg bg-surface border border-line text-xs text-ink"
                    />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setEditingHours(false)}
                  className="px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-medium text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingHours}
                  onClick={async () => {
                    setSavingHours(true);
                    try {
                      await apiRequest(`/brands/${brandId}/public-listing/hours`, {
                        method: 'PATCH',
                        body: { openingHours: draftHours },
                      });
                      setEditingHours(false);
                      pushToast('success', 'Opening hours updated');
                      bumpDataVersion();
                    } catch (err: any) {
                      pushToast('error', 'Failed to update hours', err?.message);
                    } finally {
                      setSavingHours(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {savingHours ? 'Saving...' : 'Save Hours'}
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-line text-xs">
              {publicListing.openingHours.map((h) => (
                <div key={h.day} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-medium text-ink">{h.day}</span>
                  <div className="text-right">
                    {h.isOpen ? (
                      <span className="font-mono text-ink">
                        {h.openTime} – {h.closeTime}
                      </span>
                    ) : (
                      <span className="text-muted">Closed</span>
                    )}
                    {h.notes && <div className="text-[11px] text-muted">{h.notes}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Amenities & Media Gallery */}
      {publicListing.amenities.length > 0 && (
        <section className="bg-surface border border-line rounded-2xl p-6 space-y-3">
          <h2 className="font-editorial text-2xl text-ink">Amenities & Services</h2>
          <div className="flex flex-wrap gap-2">
            {publicListing.amenities.map((am) => (
              <span
                key={am}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-elevated border border-line text-xs font-medium text-ink"
              >
                <SolarIcon name="check-circle" active size={14} className="text-success" />
                {am}
              </span>
            ))}
          </div>
        </section>
      )}

      {publicListing.galleryImages.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-editorial text-2xl text-ink">Gallery & Media</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {publicListing.galleryImages.map((img, i) => (
              <div key={i} className="rounded-2xl overflow-hidden border border-line h-48">
                <img src={img} alt={`${publicListing.title} ${i + 1}`} className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

