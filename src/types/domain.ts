export type EnterpriseType = 'holding_group' | 'single_enterprise';
export type EnterpriseStatus = 'active' | 'draft' | 'suspended' | 'archived';
export type BrandStatus = 'active' | 'draft' | 'archived';
export type ListingOwnerType = 'owned' | 'independent';
export type ListingStatus = 'active' | 'draft' | 'suspended' | 'archived';
export type LinkingStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'revoked'
  | 'unlinked';
export type BranchStatus = 'active' | 'inactive' | 'suspended' | 'archived';
export type RoleType =
  | 'super_admin'
  | 'enterprise_head_office_admin'
  | 'brand_admin'
  | 'listing_manager'
  | 'branch_manager';

export type ScopeType = 'platform' | 'enterprise' | 'brand' | 'listing' | 'branch';
export type ThemePreference = 'light' | 'dark' | 'system';
export type AccentPalette = 'terracotta' | 'emerald' | 'cobalt' | 'burgundy' | 'amber' | 'slate';
export type FontPairing = 'editorial' | 'executive' | 'architectural' | 'contemporary';

export type PermissionCode =
  | 'enterprise.create'
  | 'enterprise.view'
  | 'enterprise.update'
  | 'enterprise.suspend'
  | 'enterprise.archive'
  | 'enterprise.restore'
  | 'brand.create'
  | 'brand.view'
  | 'brand.update'
  | 'brand.activate'
  | 'brand.archive'
  | 'listing.create'
  | 'listing.view'
  | 'listing.update'
  | 'listing.suspend'
  | 'listing.archive'
  | 'linking_request.create'
  | 'linking_request.review'
  | 'linking_request.approve'
  | 'linking_request.unlink'
  | 'branch.create'
  | 'branch.view'
  | 'branch.update'
  | 'branch.set_headquarters'
  | 'branch.suspend'
  | 'branch.archive'
  | 'menu.create'
  | 'menu.update'
  | 'menu.delete'
  | 'booking.manage'
  | 'document.view'
  | 'document.upload'
  | 'document.archive'
  | 'subscription.view'
  | 'subscription.manage'
  | 'industry.view'
  | 'industry.manage'
  | 'report.view'
  | 'report.export'
  | 'user.view'
  | 'user.invite'
  | 'user.assign_role'
  | 'user.suspend'
  | 'user.revoke'
  | 'audit_log.view'
  | 'activity_log.view'
  | 'platform.settings';

export interface RoleAssignment {
  id: string;
  userId: string;
  role: RoleType;
  scopeType: ScopeType;
  scopeId: string | null;
  scopeName: string;
  enterpriseId: string | null;
  enterpriseType?: EnterpriseType | null;
  brandId: string | null;
  listingId: string | null;
  branchId: string | null;
  permissions: PermissionCode[];
  status: 'active' | 'revoked';
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  jobTitle: string;
  accountStatus: 'active' | 'pending_activation' | 'suspended';
  invitationStatus: 'activated' | 'pending' | 'expired';
  mfaEnabled: boolean;
  themePreference: ThemePreference;
  accentPalette?: AccentPalette;
  fontPairing?: FontPairing;
  language: string;
  timezone: string;
  dateFormat: string;
  numberFormat: string;
  notificationPrefs: {
    email: boolean;
    security: boolean;
    operational: boolean;
    assignments: boolean;
  };
  lastActiveAt: string | null;
  createdAt: string;
  assignments: RoleAssignment[];
  primaryAssignment: RoleAssignment | null;
  effectivePermissions: PermissionCode[];
  tutorialCompleted: boolean;
  tutorialStep: number;
}

export interface EnterpriseSocialLinks {
  linkedin?: string;
  instagram?: string;
  facebook?: string;
  x?: string;
  tiktok?: string;
  youtube?: string;
}

export interface Enterprise {
  id: string;
  code: string;
  legalName: string;
  displayName: string;
  type: EnterpriseType;
  legalEntityType: string;
  logoUrl: string | null;
  socialLinks: EnterpriseSocialLinks;
  headOfficeName: string;
  primaryIndustryId: string;
  primaryIndustryName: string;
  subcategoryId: string | null;
  subcategoryName: string | null;
  primaryCategory: string;
  country: string;
  city: string;
  address: string;
  relativeLocation?: string;
  latitude?: number | null;
  longitude?: number | null;
  website: string;
  contactEmail: string;
  contactPhone: string;
  description: string;
  status: EnterpriseStatus;
  suspensionReason: string | null;
  maxBrands: number;
  maxBranches: number;
  brandsUsed: number;
  branchesUsed: number;
  adminCount: number;
  subscriptionPlanName: string;
  subscriptionStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface Brand {
  id: string;
  enterpriseId: string;
  enterpriseName: string;
  enterpriseType: EnterpriseType;
  branchId?: string | null;
  branchName?: string | null;
  name: string;
  category: string;
  industryId: string;
  industryName: string;
  subcategoryId?: string | null;
  subcategoryName?: string | null;
  description: string;
  website: string;
  contactEmail: string;
  contactPhone: string;
  coverImage: string | null;
  status: BrandStatus;
  assignedAdminName: string | null;
  assignedAdminId: string | null;
  ownedListingsCount: number;
  linkedBusinessesCount: number;
  branchesCount: number;
  hasPublicListing?: boolean;
  publicListingStatus?: 'draft' | 'published' | null;
  designStatus?: string | null;
  designVersion?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Listing {
  id: string;
  brandId: string | null;
  brandName: string | null;
  enterpriseId: string | null;
  enterpriseType?: EnterpriseType | null;
  enterpriseName?: string | null;
  ownerType: ListingOwnerType;
  independentOwnerName: string | null;
  name: string;
  category: string;
  description: string;
  location: string;
  relativeLocation?: string;
  latitude?: number | null;
  longitude?: number | null;
  contactEmail: string;
  contactPhone: string;
  coverImage: string | null;
  status: ListingStatus;
  enabledModules: string[];
  managerName: string | null;
  managerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LinkingRequest {
  id: string;
  listingId: string;
  listingName: string;
  independentOwnerName: string;
  businessCategory: string;
  contactEmail: string;
  contactPhone: string;
  targetBrandId: string;
  targetBrandName: string;
  targetEnterpriseId: string;
  targetEnterpriseName: string;
  targetEnterpriseType?: EnterpriseType | null;
  requestedRelationship: string;
  requestedDataVisibility: string[];
  requestedPermissions: string[];
  status: LinkingStatus;
  decisionReason: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  brandId: string;
  brandName: string;
  enterpriseId: string;
  name: string;
  city: string;
  country: string;
  address: string;
  relativeLocation?: string;
  latitude?: number | null;
  longitude?: number | null;
  contactEmail: string;
  contactPhone: string;
  isHeadquarters: boolean;
  allowBrandCreation?: boolean;
  facilityBrandsCount?: number;
  managerId: string | null;
  managerName: string | null;
  status: BranchStatus;
  roomCount: number;
  occupancyRate: number;
  monthlyRevenue: number;
  enabledServices: string[];
  createdAt: string;
  updatedAt: string;
}

export interface IndustrySubcategory {
  id: string;
  industryId: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  enterpriseCount: number;
}

export interface IndustryGroup {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  archived: boolean;
  enterpriseCount: number;
  subcategories: IndustrySubcategory[];
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  audience: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  maxBrands: number;
  maxBranches: number;
  includedModules: string[];
  activeSubscriptions: number;
}

export interface EnterpriseSubscription {
  id: string;
  enterpriseId: string;
  enterpriseName: string;
  enterpriseType: EnterpriseType;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  status: 'active' | 'past_due' | 'expiring' | 'suspended';
  startDate: string;
  renewalDate: string;
  maxBrandsEntitlement: number;
  maxBranchesEntitlement: number;
  brandsUsed: number;
  branchesUsed: number;
  maxBrandsConfigured: number;
  maxBranchesConfigured: number;
  includedModules: string[];
  amountUsd: number;
  lastInvoiceNumber: string;
}

export type DocumentContractStatus = 'active' | 'expiring_soon' | 'expired' | 'superseded';

export interface DocumentRecord {
  id: string;
  enterpriseId: string | null;
  enterpriseName: string | null;
  enterpriseType?: EnterpriseType | null;
  brandId: string | null;
  branchId: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category:
    | 'Enterprise Contract'
    | 'Enterprise Documents'
    | 'Legal Documents'
    | 'Brand Documents'
    | 'Business Documents'
    | 'Branch Documents'
    | 'Subscription Documents';
  uploadedByName: string;
  archived: boolean;
  contentPreview?: string;
  contractGroupId?: string | null;
  version: number;
  contractStatus: DocumentContractStatus;
  effectiveDate?: string | null;
  expiryDate?: string | null;
  parentDocumentId?: string | null;
  versions?: DocumentRecord[];
  createdAt: string;
}

export interface Menu {
  id: string;
  listingId: string;
  name: string;
  description: string;
  menuType: 'main' | 'lunch' | 'seasonal' | 'drinks' | 'tasting';
  availabilitySchedule: string;
  startDate: string | null;
  endDate: string | null;
  status: 'published' | 'draft' | 'archived';
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MenuCategory {
  id: string;
  menuId: string;
  name: string;
  sortOrder: number;
}

export interface MenuItem {
  id: string;
  menuId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  imageUrl: string | null;
  available: boolean;
  dietaryTags: string[];
  prepNotes: string;
  sortOrder: number;
  updatedAt: string;
}

export interface Reservation {
  id: string;
  listingId: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  partySize: number;
  reservationDate: string;
  reservationTime: string;
  tableNumber: string;
  status: 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';
  specialRequests: string;
  createdAt: string;
  updatedAt: string;
}

export interface OperatingHour {
  id: string;
  listingId: string;
  dayOfWeek: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  serviceNotes: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  category: 'system' | 'security' | 'invitations' | 'approvals' | 'subscriptions' | 'operations';
  title: string;
  message: string;
  targetRoute: string | null;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  resource: string;
  resourceId: string;
  enterpriseId: string | null;
  enterpriseName: string | null;
  beforeJson: string | null;
  afterJson: string | null;
  result: 'success' | 'denied' | 'failure';
  ipAddress: string;
  correlationId: string;
  createdAt: string;
}

export interface ActivityLogEntry {
  id: string;
  scopeType: ScopeType;
  scopeId: string;
  enterpriseId: string | null;
  brandId: string | null;
  listingId: string | null;
  actorName: string;
  activity: string;
  affectedResource: string;
  outcome: 'completed' | 'declined' | 'pending' | 'blocked';
  createdAt: string;
}

export interface UserSessionInfo {
  id: string;
  deviceLabel: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface EmailOutboxRecord {
  id: string;
  recipientEmail: string;
  eventType: string;
  subject: string;
  status: 'delivered' | 'queued' | 'retried';
  attempts: number;
  createdAt: string;
}

export interface DemoAccountOption {
  email: string;
  fullName: string;
  roleLabel: string;
  scopeLabel: string;
  description: string;
  landingRoute: string;
  isCustom?: boolean;
  accountStatus?: 'active' | 'pending_activation' | 'suspended';
}

export interface PublicListingHour {
  day: string;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  notes?: string;
}

export interface FeaturedServiceItem {
  id: string;
  title: string;
  description: string;
  priceLabel?: string;
  badge?: string;
}

export interface BrandPublicListing {
  id: string;
  brandId: string;
  brandName?: string;
  enterpriseId: string;
  enterpriseName?: string;
  title: string;
  tagline: string;
  category: string;
  description: string;
  location: string;
  relativeLocation: string;
  latitude: number | null;
  longitude: number | null;
  contactEmail: string;
  contactPhone: string;
  website: string;
  socialLinks: EnterpriseSocialLinks;
  managerId: string | null;
  managerName: string | null;
  openingHours: PublicListingHour[];
  amenities: string[];
  featuredServices: FeaturedServiceItem[];
  coverImage: string | null;
  galleryImages: string[];
  videoUrl: string;
  status: 'draft' | 'published';
  createdAt: string;
  updatedAt: string;
}

export type DesignBlockType =
  | 'hero'
  | 'about'
  | 'hours'
  | 'location'
  | 'amenities'
  | 'featured_services'
  | 'linked_businesses'
  | 'owned_venues'
  | 'gallery'
  | 'contact_social';

export interface DesignBlock {
  id: string;
  type: DesignBlockType;
  title: string;
  subtitle?: string;
  content?: string;
  variant?: 'editorial' | 'card' | 'split' | 'minimal';
  visible: boolean;
  highlightColor?: string;
  selectedLinkedIds?: string[];
}

export type BrandDesignStatus = 'draft' | 'pending_approval' | 'approved' | 'declined' | 'superseded';

export interface BrandDesign {
  id: string;
  brandId: string;
  brandName?: string;
  enterpriseId: string;
  enterpriseName?: string;
  enterpriseType?: EnterpriseType | null;
  templateId: string;
  templateName: string;
  title: string;
  version: number;
  status: BrandDesignStatus;
  blocks: DesignBlock[];
  themeConfig: {
    accentColor?: string;
    layoutStyle?: 'editorial' | 'modern' | 'executive';
    showLinkedBusinesses?: boolean;
  };
  linkedListingIds: string[];
  decisionReason: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  submittedByName: string | null;
  submittedAt: string | null;
  parentDesignId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrandDesignChangeRequest {
  id: string;
  brandId: string;
  brandName?: string;
  enterpriseId: string;
  designId: string | null;
  requestedById: string;
  requestedByName: string;
  subject: string;
  details: string;
  targetSection: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolutionNote: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SwitchableWorkspaceOption {
  id: string;
  assignmentId?: string;
  role: RoleType;
  scopeType: ScopeType;
  scopeId: string;
  label: string;
  sublabel: string;
  category: 'assigned' | 'brand' | 'branch' | 'listing' | 'enterprise';
  route: string;
  enterpriseId: string | null;
  brandId: string | null;
  listingId: string | null;
  branchId: string | null;
  isActive?: boolean;
}
