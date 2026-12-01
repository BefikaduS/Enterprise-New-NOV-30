import crypto from 'node:crypto';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { clearDemoData, db, getWorkspaceDataMode, seedDatabase } from './db.ts';
import {
  canAccessBranch,
  canAccessBrand,
  canAccessEnterprise,
  canAccessListing,
  canMutateListing,
  createNotification,
  getClientIp,
  getSessionInactivityMs,
  hasPermission,
  loadUserProfile,
  queueEmailNotification,
  recordActivityLog,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from './auth.ts';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  ALLOWED_UPLOAD_MIMES,
  generateSessionToken,
  generateTemporaryPassword,
  hashSecret,
  hashToken,
  ROLE_DEFAULT_PERMISSIONS,
  sanitizeCsvCell,
  validateFileMagicBytes,
  validatePermanentPassword,
  verifySecret,
} from './security.ts';
import type { DemoAccountOption, PermissionCode, RoleType, ScopeType } from '../src/types/domain.ts';
import { registerExtendedRoutes } from './extendedRoutes.ts';

export const apiRouter = Router();
registerExtendedRoutes(apiRouter);

const DEMO_ACCOUNTS: DemoAccountOption[] = [
  {
    email: 'superadmin@demo.enterprise.local',
    fullName: 'Elena Tesfaye',
    roleLabel: 'Super Admin',
    scopeLabel: 'Entire Platform',
    description: 'Global governance across 16 enterprises, 25 brands, 35 listings, subscriptions, and immutable audit logs.',
    landingRoute: '/platform/dashboard',
  },
  {
    email: 'midroc.admin@demo.enterprise.local',
    fullName: 'Dawit Bekele',
    roleLabel: 'Head Office Admin',
    scopeLabel: 'MIDROC Holding Group',
    description: 'Holding group workspace managing Sheraton and MOHA primary brands, linking approvals, and enterprise documents.',
    landingRoute: '/enterprise/ent-midroc/dashboard',
  },
  {
    email: 'sheraton.admin@demo.enterprise.local',
    fullName: 'Hanna Girma',
    roleLabel: 'Brand Admin',
    scopeLabel: 'Sheraton Brand',
    description: 'Brand workspace managing Aqua Spa, Club, Stagioni linked partnership, and listing managers.',
    landingRoute: '/brand/brand-sheraton/dashboard',
  },
  {
    email: 'haile.admin@demo.enterprise.local',
    fullName: 'Solomon Tadesse',
    roleLabel: 'Full Head Office Admin',
    scopeLabel: 'Haile Resort (Single Enterprise)',
    description: 'Single enterprise workspace managing Haile Resort primary brand, Hawassa HQ, and regional branches.',
    landingRoute: '/enterprise/ent-haile/dashboard',
  },
  {
    email: 'stagioni.manager@demo.enterprise.local',
    fullName: 'Marco Bellini',
    roleLabel: 'Listing Manager',
    scopeLabel: 'Stagioni Restaurant',
    description: 'Independent operational workspace managing menus, 24 dishes, reservations, and service hours.',
    landingRoute: '/listing/list-stagioni/dashboard',
  },
];

function issueSessionForUser(userId: string, req: Request, deviceLabel = 'Web Browser Session'): string {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + getSessionInactivityMs());
  const sessionId = `sess-${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, device_label, ip_address, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    userId,
    tokenHash,
    deviceLabel,
    getClientIp(req),
    now.toISOString(),
    now.toISOString(),
    expires.toISOString()
  );
  db.prepare('UPDATE users SET last_active_at = ? WHERE id = ?').run(now.toISOString(), userId);
  return token;
}

function getLandingRouteForUser(userId: string, preferredAssignmentId?: string | null): string {
  const profile = loadUserProfile(userId, preferredAssignmentId);
  const primary = profile?.primaryAssignment;
  if (!primary) return '/account/profile';
  if (primary.role === 'super_admin') return '/platform/dashboard';
  if (primary.role === 'enterprise_head_office_admin' && primary.enterpriseId) {
    return `/enterprise/${primary.enterpriseId}/dashboard`;
  }
  if (primary.role === 'brand_admin' && primary.brandId) {
    return `/brand/${primary.brandId}/dashboard`;
  }
  if (primary.role === 'listing_manager' && primary.listingId) {
    return `/listing/${primary.listingId}/dashboard`;
  }
  if (primary.role === 'branch_manager' && primary.enterpriseId) {
    return primary.branchId
      ? `/enterprise/${primary.enterpriseId}/branches/${primary.branchId}`
      : `/enterprise/${primary.enterpriseId}/branches`;
  }
  return '/account/profile';
}

function mapEnterpriseRow(e: any) {
  const brandsCount = (
    db.prepare(`SELECT COUNT(*) as c FROM brands WHERE enterprise_id = ? AND branch_id IS NULL AND status != 'archived'`).get(e.id) as any
  ).c;
  const branchesCount = (
    db.prepare(`SELECT COUNT(*) as c FROM branches WHERE enterprise_id = ? AND status != 'archived'`).get(e.id) as any
  ).c;
  const adminCount = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT user_id) as c FROM role_assignments WHERE enterprise_id = ? AND status = 'active'`
      )
      .get(e.id) as any
  ).c;
  const ind = db.prepare('SELECT name FROM industries WHERE id = ?').get(e.primary_industry_id) as any;
  const sub = e.subcategory_id
    ? (db.prepare('SELECT name FROM industry_subcategories WHERE id = ?').get(e.subcategory_id) as any)
    : null;
  const subRec = db
    .prepare(
      `SELECT s.status, p.name as plan_name FROM subscriptions s
       JOIN subscription_plans p ON p.id = s.plan_id WHERE s.enterprise_id = ?`
    )
    .get(e.id) as any;

  let socialLinks: Record<string, string> = {};
  try {
    socialLinks = JSON.parse(e.social_links_json || '{}') || {};
  } catch {
    socialLinks = {};
  }

  return {
    id: e.id,
    code: e.code,
    legalName: e.legal_name,
    displayName: e.display_name,
    type: e.type,
    legalEntityType:
      e.legal_entity_type || (e.type === 'holding_group' ? 'Holding Group' : 'Private Limited Company (PLC)'),
    logoUrl: e.logo_url || null,
    socialLinks,
    headOfficeName: e.head_office_name,
    primaryIndustryId: e.primary_industry_id || '',
    primaryIndustryName: ind?.name || e.legal_entity_type || 'Enterprise',
    subcategoryId: e.subcategory_id || null,
    subcategoryName: sub?.name || null,
    primaryCategory: e.primary_category || e.legal_entity_type || '',
    country: e.country,
    city: e.city,
    address: e.address,
    relativeLocation: e.relative_location || '',
    latitude: e.latitude ?? null,
    longitude: e.longitude ?? null,
    website: e.website,
    contactEmail: e.contact_email,
    contactPhone: e.contact_phone,
    description: e.description,
    status: e.status,
    suspensionReason: e.suspension_reason,
    maxBrands: e.max_brands,
    maxBranches: e.max_branches,
    brandsUsed: brandsCount,
    branchesUsed: branchesCount,
    adminCount,
    subscriptionPlanName: subRec?.plan_name || 'Enterprise Growth',
    subscriptionStatus: subRec?.status || 'active',
    createdAt: e.created_at,
    updatedAt: e.updated_at,
  };
}

function mapBrandRow(b: any) {
  const ent = db.prepare('SELECT display_name, type FROM enterprises WHERE id = ?').get(b.enterprise_id) as any;
  const ind = db.prepare('SELECT name FROM industries WHERE id = ?').get(b.industry_id) as any;
  const sub = b.subcategory_id
    ? (db.prepare('SELECT name FROM industry_subcategories WHERE id = ?').get(b.subcategory_id) as any)
    : null;
  const admin = b.assigned_admin_id
    ? (db.prepare('SELECT full_name FROM users WHERE id = ?').get(b.assigned_admin_id) as any)
    : null;
  const ownedCount = (
    db
      .prepare(`SELECT COUNT(*) as c FROM listings WHERE brand_id = ? AND owner_type = 'owned' AND status != 'archived'`)
      .get(b.id) as any
  ).c;
  const linkedCount = (
    db
      .prepare(`SELECT COUNT(*) as c FROM listing_relationships WHERE target_brand_id = ? AND status = 'approved'`)
      .get(b.id) as any
  ).c;
  const branchCount = (
    db.prepare(`SELECT COUNT(*) as c FROM branches WHERE brand_id = ? AND status != 'archived'`).get(b.id) as any
  ).c;
  const pubListing = db
    .prepare(`SELECT id, status FROM brand_public_listings WHERE brand_id = ?`)
    .get(b.id) as any;
  const latestDesign = db
    .prepare(`SELECT status, version FROM brand_designs WHERE brand_id = ? ORDER BY version DESC, updated_at DESC LIMIT 1`)
    .get(b.id) as any;
  const branchRow = b.branch_id
    ? (db.prepare('SELECT name FROM branches WHERE id = ?').get(b.branch_id) as any)
    : null;

  return {
    id: b.id,
    enterpriseId: b.enterprise_id,
    enterpriseName: ent?.display_name || '',
    enterpriseType: ent?.type || 'holding_group',
    branchId: b.branch_id || null,
    branchName: branchRow?.name || null,
    name: b.name,
    category: b.category,
    industryId: b.industry_id,
    industryName: ind?.name || '',
    subcategoryId: b.subcategory_id || null,
    subcategoryName: sub?.name || null,
    description: b.description,
    website: b.website,
    contactEmail: b.contact_email,
    contactPhone: b.contact_phone,
    coverImage: b.cover_image,
    status: b.status,
    assignedAdminId: b.assigned_admin_id,
    assignedAdminName: admin?.full_name || null,
    ownedListingsCount: ownedCount,
    linkedBusinessesCount: linkedCount,
    branchesCount: branchCount,
    hasPublicListing: Boolean(pubListing),
    publicListingStatus: pubListing?.status || null,
    designStatus: latestDesign?.status || null,
    designVersion: latestDesign?.version || null,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

function mapListingRow(l: any) {
  const brand = l.brand_id ? (db.prepare('SELECT name FROM brands WHERE id = ?').get(l.brand_id) as any) : null;
  const ent = l.enterprise_id ? (db.prepare('SELECT type, display_name FROM enterprises WHERE id = ?').get(l.enterprise_id) as any) : null;
  const mgr = l.manager_id ? (db.prepare('SELECT full_name FROM users WHERE id = ?').get(l.manager_id) as any) : null;
  return {
    id: l.id,
    brandId: l.brand_id,
    brandName: brand?.name || null,
    enterpriseId: l.enterprise_id,
    enterpriseType: ent?.type || null,
    enterpriseName: ent?.display_name || null,
    ownerType: l.owner_type,
    independentOwnerName: l.independent_owner_name,
    name: l.name,
    category: l.category,
    description: l.description,
    location: l.location,
    relativeLocation: l.relative_location || '',
    latitude: l.latitude ?? null,
    longitude: l.longitude ?? null,
    contactEmail: l.contact_email,
    contactPhone: l.contact_phone,
    coverImage: l.cover_image,
    status: l.status,
    enabledModules: JSON.parse(l.enabled_modules_json || '[]'),
    managerId: l.manager_id,
    managerName: mgr?.full_name || null,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
  };
}

function mapBranchRow(b: any) {
  const brand = db.prepare('SELECT name FROM brands WHERE id = ?').get(b.brand_id) as any;
  const mgr = b.manager_id ? (db.prepare('SELECT full_name FROM users WHERE id = ?').get(b.manager_id) as any) : null;
  const facilityBrandsCount = (
    db.prepare(`SELECT COUNT(*) as c FROM brands WHERE branch_id = ? AND status != 'archived'`).get(b.id) as any
  ).c;
  return {
    id: b.id,
    brandId: b.brand_id,
    brandName: brand?.name || '',
    enterpriseId: b.enterprise_id,
    name: b.name,
    city: b.city,
    country: b.country,
    address: b.address,
    relativeLocation: b.relative_location || '',
    latitude: b.latitude ?? null,
    longitude: b.longitude ?? null,
    contactEmail: b.contact_email,
    contactPhone: b.contact_phone,
    isHeadquarters: Boolean(b.is_headquarters),
    allowBrandCreation: Boolean(b.allow_brand_creation),
    facilityBrandsCount,
    managerId: b.manager_id,
    managerName: mgr?.full_name || null,
    status: b.status,
    roomCount: b.room_count,
    occupancyRate: b.occupancy_rate,
    monthlyRevenue: b.monthly_revenue,
    enabledServices: JSON.parse(b.enabled_services_json || '[]'),
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

// ============================================================
// AUTHENTICATION, DEMO SWITCHING, ONBOARDING & PASSWORD RESET
// ============================================================

apiRouter.get('/auth/demo-accounts', (_req, res) => {
  const allUsers = db
    .prepare(`SELECT id, email, full_name, job_title, account_status FROM users WHERE account_status != 'suspended' ORDER BY created_at DESC`)
    .all() as Array<{ id: string; email: string; full_name: string; job_title: string; account_status: string }>;

  const usersByEmail = new Map(allUsers.map((u) => [u.email.toLowerCase(), u]));
  const seededCoreEmails = new Set(DEMO_ACCOUNTS.map((a) => a.email.toLowerCase()));

  const accounts: DemoAccountOption[] = [];

  // 1. Core demo identities that currently exist in DB
  for (const acc of DEMO_ACCOUNTS) {
    const row = usersByEmail.get(acc.email.toLowerCase());
    if (row) {
      accounts.push({
        ...acc,
        isCustom: false,
        accountStatus: row.account_status as DemoAccountOption['accountStatus'],
      });
    }
  }

  // 2. All user-created administrators & enterprise Head Office Admins (random hex usr-xxxxxxxxxx IDs)
  const roleDisplayMap: Record<RoleType, string> = {
    super_admin: 'Super Admin',
    enterprise_head_office_admin: 'Head Office Admin',
    brand_admin: 'Brand Admin',
    listing_manager: 'Venue Manager',
    branch_manager: 'Branch Manager',
  };

  for (const u of allUsers) {
    if (seededCoreEmails.has(u.email.toLowerCase())) continue;
    if (!/^usr-[0-9a-f]{10}$/.test(u.id)) continue;

    const profile = loadUserProfile(u.id);
    const primary = profile?.primaryAssignment;
    if (!primary) continue;

    const roleLabel =
      primary.role === 'enterprise_head_office_admin' && primary.enterpriseType === 'single_enterprise'
        ? 'Head Office Admin (Single Enterprise)'
        : primary.role === 'enterprise_head_office_admin'
          ? 'Head Office Admin (Holding Group)'
          : roleDisplayMap[primary.role] || 'Administrator';

    const statusSuffix =
      u.account_status === 'pending_activation'
        ? 'Pending first-login activation — click to launch workspace or sign in with temporary password.'
        : `Active ${roleLabel} workspace for ${primary.scopeName}.`;

    accounts.push({
      email: u.email,
      fullName: u.full_name,
      roleLabel,
      scopeLabel: primary.scopeName,
      description: statusSuffix,
      landingRoute: getLandingRouteForUser(u.id),
      isCustom: true,
      accountStatus: u.account_status as DemoAccountOption['accountStatus'],
    });
  }

  res.json({ demoMode: true, dataMode: getWorkspaceDataMode(), accounts });
});

apiRouter.post('/auth/demo-switch', (req, res) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid account email address is required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const userRow = db.prepare('SELECT id, full_name, account_status FROM users WHERE email = ?').get(email) as any;
  if (!userRow) {
    res.status(404).json({ error: 'Account identity not found in the current workspace.' });
    return;
  }
  if (userRow.account_status === 'suspended') {
    res.status(403).json({ error: 'This administrator account is currently suspended.' });
    return;
  }
  const activeAssignment = db
    .prepare(`SELECT role, scope_name FROM role_assignments WHERE user_id = ? AND status = 'active' LIMIT 1`)
    .get(userRow.id) as any;
  if (!activeAssignment) {
    res.status(403).json({ error: 'This account does not have an active workspace role assigned.' });
    return;
  }
  if (userRow.account_status !== 'active') {
    db.prepare(`UPDATE users SET account_status = 'active', invitation_status = 'activated' WHERE id = ?`).run(
      userRow.id
    );
  }
  const token = issueSessionForUser(userRow.id, req, `Workspace Switcher (${activeAssignment.role})`);
  const profile = loadUserProfile(userRow.id)!;
  res.json({
    token,
    user: profile,
    landingRoute: getLandingRouteForUser(userRow.id),
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const parsed = z
    .object({
      email: z.string().email(),
      password: z.string().min(1),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide both email and password.' });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
  if (!userRow) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  if (userRow.account_status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended. Contact your administrator.' });
    return;
  }

  // Check if user is pending first-login temporary credential onboarding
  if (userRow.account_status === 'pending_activation') {
    const temp = db
      .prepare(
        `SELECT * FROM temporary_credentials WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`
      )
      .get(userRow.id) as any;
    if (temp && new Date(temp.expires_at).getTime() > Date.now() && verifySecret(parsed.data.password, temp.credential_hash)) {
      res.json({
        requiresOnboarding: true,
        email: userRow.email,
        fullName: userRow.full_name,
        message: 'Temporary credential verified. Please configure your permanent password.',
      });
      return;
    }
    res.status(401).json({
      error: 'Invalid or expired temporary credential. Contact your administrator for a new credential.',
    });
    return;
  }

  if (!userRow.password_hash || !verifySecret(parsed.data.password, userRow.password_hash)) {
    recordAuditLog({
      actorId: userRow.id,
      actorName: userRow.full_name,
      actorRole: 'Unauthenticated',
      action: 'auth.login_failed',
      resource: 'Session',
      resourceId: userRow.id,
      result: 'failure',
      ipAddress: getClientIp(req),
    });
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  const token = issueSessionForUser(userRow.id, req, 'Meridian Web Client');
  const profile = loadUserProfile(userRow.id)!;
  recordAuditLog({
    actorId: profile.id,
    actorName: profile.fullName,
    actorRole: profile.primaryAssignment?.role || 'user',
    action: 'auth.login',
    resource: 'Session',
    resourceId: profile.id,
    result: 'success',
    ipAddress: getClientIp(req),
  });
  queueEmailNotification(profile.email, 'new_device_signin', 'New sign-in to your Meridian Enterprise workspace');

  res.json({
    token,
    user: profile,
    landingRoute: getLandingRouteForUser(profile.id),
  });
});

apiRouter.post('/auth/first-login/validate', (req, res) => {
  const parsed = z
    .object({
      email: z.string().email(),
      temporaryPassword: z.string().min(4),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and temporary credential are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
  if (!user || user.account_status !== 'pending_activation') {
    res.status(401).json({ error: 'Invalid or already activated invitation.' });
    return;
  }
  const temp = db
    .prepare(
      `SELECT * FROM temporary_credentials WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id) as any;

  if (!temp) {
    res.status(401).json({ error: 'No active temporary credential exists for this account.' });
    return;
  }
  if (new Date(temp.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Temporary credential has expired. Ask your Super Admin to regenerate it.' });
    return;
  }
  if (!verifySecret(parsed.data.temporaryPassword, temp.credential_hash)) {
    res.status(401).json({ error: 'Temporary credential did not match.' });
    return;
  }

  const assignment = db
    .prepare(`SELECT role, scope_name FROM role_assignments WHERE user_id = ? AND status = 'active' LIMIT 1`)
    .get(user.id) as any;

  res.json({
    valid: true,
    fullName: user.full_name,
    email: user.email,
    role: assignment?.role || 'administrator',
    scopeName: assignment?.scope_name || 'Assigned Workspace',
  });
});

apiRouter.post('/auth/first-login/complete', (req, res) => {
  const parsed = z
    .object({
      email: z.string().email(),
      temporaryPassword: z.string().min(4),
      newPassword: z.string().min(12),
      enableMfa: z.boolean().optional().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all onboarding fields. Permanent password requires 12+ characters.' });
    return;
  }

  const pwError = validatePermanentPassword(parsed.data.newPassword);
  if (pwError) {
    res.status(400).json({ error: pwError });
    return;
  }

  const email = parsed.data.email.toLowerCase().trim();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
  if (!user || user.account_status !== 'pending_activation') {
    res.status(400).json({ error: 'Account is not awaiting temporary activation.' });
    return;
  }

  const temp = db
    .prepare(
      `SELECT * FROM temporary_credentials WHERE user_id = ? AND used_at IS NULL AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id) as any;

  if (!temp || new Date(temp.expires_at).getTime() < Date.now() || !verifySecret(parsed.data.temporaryPassword, temp.credential_hash)) {
    res.status(401).json({ error: 'Temporary credential is invalid or expired.' });
    return;
  }

  const now = new Date().toISOString();
  const newHash = hashSecret(parsed.data.newPassword);

  db.transaction(() => {
    // Invalidate all temporary credentials for this user immediately
    db.prepare(`UPDATE temporary_credentials SET used_at = ? WHERE user_id = ? AND used_at IS NULL`).run(now, user.id);
    db.prepare(
      `UPDATE users SET password_hash = ?, account_status = 'active', invitation_status = 'activated', mfa_enabled = ?, last_active_at = ? WHERE id = ?`
    ).run(newHash, parsed.data.enableMfa ? 1 : 0, now, user.id);
  })();

  const token = issueSessionForUser(user.id, req, 'Activated Onboarding Session');
  const profile = loadUserProfile(user.id)!;

  recordAuditLog({
    actorId: profile.id,
    actorName: profile.fullName,
    actorRole: profile.primaryAssignment?.role || 'administrator',
    action: 'user.account_activated',
    resource: 'Administrator',
    resourceId: profile.id,
    enterpriseId: profile.primaryAssignment?.enterpriseId || null,
    after: { mfaEnabled: profile.mfaEnabled, tempCredentialInvalidated: true },
    ipAddress: getClientIp(req),
  });
  queueEmailNotification(profile.email, 'account_activated', 'Your Meridian Enterprise account is now active');
  createNotification({
    userId: 'usr-super',
    category: 'invitations',
    title: 'Administrator invitation activated',
    message: `${profile.fullName} (${profile.email}) completed permanent password setup.`,
    targetRoute: '/platform/administrators',
  });

  res.json({
    token,
    user: profile,
    landingRoute: getLandingRouteForUser(profile.id),
  });
});

apiRouter.post('/auth/forgot-password', (req, res) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const user = db.prepare('SELECT id, email, full_name FROM users WHERE email = ?').get(email) as any;

  let demoResetCode: string | undefined;
  if (user) {
    const rawToken = `RST-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const now = new Date();
    const exp = new Date(now.getTime() + 1000 * 60 * 30);
    db.prepare(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(`prt-${crypto.randomBytes(6).toString('hex')}`, user.id, hashToken(rawToken), exp.toISOString(), now.toISOString());

    queueEmailNotification(user.email, 'password_reset_request', 'Single-use password reset link for Meridian Enterprise');
    recordAuditLog({
      actorId: user.id,
      actorName: user.full_name,
      actorRole: 'User',
      action: 'auth.password_reset_requested',
      resource: 'User',
      resourceId: user.id,
      ipAddress: getClientIp(req),
    });
    // Exposed strictly for interactive demo sandbox testing; email delivery is tracked in email_outbox
    if (email.endsWith('.enterprise.local')) {
      demoResetCode = rawToken;
    }
  }

  // Generic anti-enumeration message
  res.json({
    message: 'If an account matches that email address, a single-use password reset link has been dispatched.',
    demoResetToken: demoResetCode,
  });
});

apiRouter.post('/auth/reset-password', (req, res) => {
  const parsed = z
    .object({
      token: z.string().min(6),
      newPassword: z.string().min(12),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Reset token and new 12+ character password are required.' });
    return;
  }
  const pwErr = validatePermanentPassword(parsed.data.newPassword);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }

  const row = db
    .prepare(`SELECT * FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL`)
    .get(hashToken(parsed.data.token.trim())) as any;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Password reset token is invalid or has expired.' });
    return;
  }

  const user = db.prepare('SELECT id, email, full_name FROM users WHERE id = ?').get(row.user_id) as any;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, row.id);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashSecret(parsed.data.newPassword), user.id);
    // Revoke all active sessions on password reset
    db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, user.id);
  })();

  queueEmailNotification(user.email, 'password_changed', 'Your Meridian Enterprise password was reset and active sessions were signed out');
  recordAuditLog({
    actorId: user.id,
    actorName: user.full_name,
    actorRole: 'User',
    action: 'auth.password_reset_completed',
    resource: 'User',
    resourceId: user.id,
    after: { sessionsRevoked: true },
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password updated and all prior active sessions have been revoked.' });
});

apiRouter.post('/auth/logout', requireAuth, (req, res) => {
  db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    req.auth!.sessionId
  );
  res.json({ success: true });
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    user: req.auth!.user,
    landingRoute: getLandingRouteForUser(req.auth!.user.id, req.auth!.user.primaryAssignment?.id),
  });
});

apiRouter.post('/demo/reset', requireAuth, (req, res) => {
  const email = req.auth!.user.email;
  seedDatabase(true);
  const reseeded = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as any;
  const targetUserId = reseeded?.id || 'usr-super';
  const token = issueSessionForUser(targetUserId, req, 'Demo Reset Session');
  const profile = loadUserProfile(targetUserId)!;
  res.json({
    message: 'Full demo dataset restored.',
    dataMode: 'demo',
    token,
    user: profile,
    landingRoute: getLandingRouteForUser(targetUserId),
  });
});

apiRouter.post('/demo/clear', requireAuth, (req, res) => {
  clearDemoData();
  const targetUserId = 'usr-super';
  const token = issueSessionForUser(targetUserId, req, 'Clean Workspace Session');
  const profile = loadUserProfile(targetUserId)!;
  res.json({
    message: 'All demo data cleared to 0. Clean empty workspace is ready.',
    dataMode: 'clean',
    token,
    user: profile,
    landingRoute: '/platform/dashboard',
  });
});

// ============================================================
// PLATFORM DASHBOARD & ENTERPRISES (SUPER ADMIN)
// ============================================================

apiRouter.get('/platform/dashboard', requireAuth, requirePermission('audit_log.view'), (_req, res) => {
  const activeEnterprises = (db.prepare(`SELECT COUNT(*) as c FROM enterprises WHERE status = 'active'`).get() as any).c;
  const suspendedEnterprises = (db.prepare(`SELECT COUNT(*) as c FROM enterprises WHERE status = 'suspended'`).get() as any).c;
  const holdingGroups = (db.prepare(`SELECT COUNT(*) as c FROM enterprises WHERE type = 'holding_group' AND status != 'archived'`).get() as any).c;
  const singleEnterprises = (db.prepare(`SELECT COUNT(*) as c FROM enterprises WHERE type = 'single_enterprise' AND status != 'archived'`).get() as any).c;
  const activePrimaryBrands = (db.prepare(`SELECT COUNT(*) as c FROM brands WHERE status = 'active'`).get() as any).c;
  const totalPrimaryBrands = (db.prepare(`SELECT COUNT(*) as c FROM brands WHERE status != 'archived'`).get() as any).c;
  const totalListings = (db.prepare(`SELECT COUNT(*) as c FROM listings WHERE status != 'archived'`).get() as any).c;
  const pendingInvitations = (db.prepare(`SELECT COUNT(*) as c FROM users WHERE invitation_status = 'pending'`).get() as any).c;
  const pendingLinkingRequests = (db.prepare(`SELECT COUNT(*) as c FROM linking_requests WHERE status = 'pending'`).get() as any).c;

  const suspendedList = db
    .prepare(`SELECT id, display_name, type, suspension_reason, updated_at FROM enterprises WHERE status = 'suspended'`)
    .all() as any[];

  const capacityAlerts = (db.prepare(`SELECT * FROM enterprises WHERE status = 'active'`).all() as any[])
    .map(mapEnterpriseRow)
    .filter((e) =>
      e.type === 'holding_group'
        ? e.maxBrands > 0 && e.brandsUsed / e.maxBrands >= 0.75
        : e.maxBranches > 0 && e.branchesUsed / e.maxBranches >= 0.75
    );

  const subIssues = db
    .prepare(
      `SELECT s.*, e.display_name, p.name as plan_name FROM subscriptions s
       JOIN enterprises e ON e.id = s.enterprise_id
       JOIN subscription_plans p ON p.id = s.plan_id
       WHERE s.status != 'active'`
    )
    .all() as any[];

  const planDistribution = db
    .prepare(
      `SELECT p.name, COUNT(s.id) as count, SUM(s.amount_usd) as annualRevenue
       FROM subscription_plans p
       LEFT JOIN subscriptions s ON s.plan_id = p.id
       GROUP BY p.id`
    )
    .all();

  const recentChanges = db
    .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 8`)
    .all()
    .map((a: any) => ({
      id: a.id,
      actorName: a.actor_name,
      actorRole: a.actor_role,
      action: a.action,
      resource: a.resource,
      resourceId: a.resource_id,
      enterpriseName: a.enterprise_name,
      result: a.result,
      createdAt: a.created_at,
    }));

  res.json({
    metrics: {
      activeEnterprises,
      activePrimaryBrands,
      totalPrimaryBrands,
      totalListings,
      pendingInvitations,
      pendingLinkingRequests,
      suspendedEnterprises,
    },
    distribution: [
      { name: 'Holding Groups', count: holdingGroups },
      { name: 'Single Enterprises', count: singleEnterprises },
    ],
    planDistribution,
    attention: {
      suspendedEnterprises: suspendedList,
      capacityAlerts: capacityAlerts.map((e) => ({
        id: e.id,
        displayName: e.displayName,
        type: e.type,
        used: e.type === 'holding_group' ? e.brandsUsed : e.branchesUsed,
        max: e.type === 'holding_group' ? e.maxBrands : e.maxBranches,
      })),
      subscriptionIssues: subIssues.map((s) => ({
        enterpriseId: s.enterprise_id,
        enterpriseName: s.display_name,
        planName: s.plan_name,
        status: s.status,
        renewalDate: s.renewal_date,
      })),
    },
    recentChanges,
    lastUpdatedAt: new Date().toISOString(),
  });
});

apiRouter.get('/enterprises/summary', requireAuth, requirePermission('enterprise.create'), (_req, res) => {
  const summarize = (type: string) => {
    const rows = db.prepare('SELECT status, COUNT(*) as c FROM enterprises WHERE type = ? GROUP BY status').all(type) as any[];
    const map: Record<string, number> = { active: 0, suspended: 0, draft: 0, archived: 0 };
    let total = 0;
    for (const r of rows) {
      map[r.status] = r.c;
      if (r.status !== 'archived') total += r.c;
    }
    return { total, active: map.active, suspended: map.suspended, draft: map.draft, archived: map.archived };
  };
  res.json({
    holdingGroups: summarize('holding_group'),
    singleEnterprises: summarize('single_enterprise'),
  });
});

apiRouter.get('/enterprises', requireAuth, (req, res) => {
  const auth = req.auth!;
  const { type, industryId, subcategoryId, status, search, subscription, city } = req.query as Record<string, string>;

  let sql = 'SELECT * FROM enterprises WHERE 1=1';
  const params: any[] = [];

  if (!auth.isSuperAdmin) {
    const allowedIds = auth.user.assignments
      .filter((a) => a.scopeType === 'enterprise' && a.enterpriseId)
      .map((a) => a.enterpriseId!);
    if (allowedIds.length === 0) {
      res.status(403).json({ error: 'Your role does not have enterprise directory access.' });
      return;
    }
    sql += ` AND id IN (${allowedIds.map(() => '?').join(',')})`;
    params.push(...allowedIds);
  }

  if (type && (type === 'holding_group' || type === 'single_enterprise')) {
    sql += ' AND type = ?';
    params.push(type);
  }
  if (industryId) {
    sql += ' AND primary_industry_id = ?';
    params.push(industryId);
  }
  if (subcategoryId) {
    sql += ' AND subcategory_id = ?';
    params.push(subcategoryId);
  }
  if (status && status !== 'all') {
    sql += ' AND status = ?';
    params.push(status);
  } else {
    sql += ` AND status != 'archived'`;
  }
  if (city) {
    sql += ' AND LOWER(city) LIKE ?';
    params.push(`%${city.toLowerCase()}%`);
  }
  if (search) {
    sql += ' AND (LOWER(display_name) LIKE ? OR LOWER(legal_name) LIKE ? OR LOWER(code) LIKE ?)';
    const q = `%${search.toLowerCase()}%`;
    params.push(q, q, q);
  }

  sql += ' ORDER BY created_at DESC';
  let items = (db.prepare(sql).all(...params) as any[]).map(mapEnterpriseRow);
  if (subscription && subscription !== 'all') {
    items = items.filter((e) => e.subscriptionPlanName.toLowerCase().includes(subscription.toLowerCase()));
  }

  res.json({ items, total: items.length, lastUpdatedAt: new Date().toISOString() });
});

apiRouter.post('/enterprises', requireAuth, requirePermission('enterprise.create'), (req, res) => {
  const idemKey = (req.headers['x-idempotency-key'] as string) || req.body?.idempotencyKey;
  if (idemKey) {
    const cached = db.prepare('SELECT response_json FROM idempotency_keys WHERE key = ?').get(idemKey) as any;
    if (cached) {
      res.status(200).json(JSON.parse(cached.response_json));
      return;
    }
  }

  const socialLinksSchema = z
    .object({
      linkedin: z.string().max(300).optional(),
      instagram: z.string().max(300).optional(),
      facebook: z.string().max(300).optional(),
      x: z.string().max(300).optional(),
      tiktok: z.string().max(300).optional(),
      youtube: z.string().max(300).optional(),
    })
    .optional();

  const schema = z.object({
    type: z.enum(['holding_group', 'single_enterprise']),
    legalEntityType: z.string().min(2).max(120).optional(),
    logoUrl: z
      .string()
      .max(2_800_000)
      .refine(
        (v) =>
          v === '' ||
          /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) ||
          /^https?:\/\/.+/.test(v),
        { message: 'Logo must be a valid PNG, JPG, WebP, or GIF image.' }
      )
      .nullable()
      .optional(),
    socialLinks: socialLinksSchema,
    legalName: z.string().min(2),
    displayName: z.string().min(2),
    primaryIndustryId: z.string().optional().nullable(),
    subcategoryId: z.string().nullable().optional(),
    primaryCategory: z.string().optional().default(''),
    country: z.string().min(2),
    city: z.string().min(2),
    address: z.string().min(2),
    relativeLocation: z.string().optional().default(''),
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
    website: z.string().optional().default(''),
    contactEmail: z.string().email(),
    contactPhone: z.string().min(4),
    description: z.string().optional().default(''),
    maxBrands: z.number().int().min(1).max(50),
    maxBranches: z.number().int().min(0).max(100),
    planId: z.string().min(1),
    billingCycle: z.enum(['monthly', 'annual']),
    initialBrands: z
      .array(
        z.object({
          name: z.string().min(2),
          industryId: z.string().nullable().optional(),
          subcategoryId: z.string().nullable().optional(),
          category: z.string().min(1).optional().default('General'),
          description: z.string().optional().default(''),
        })
      )
      .min(1),
    headOfficeName: z.string().min(2),
    assignHeadOfficeAdmin: z.boolean().optional().default(false),
    headOfficeAdminName: z.string().optional().default(''),
    headOfficeAdminEmail: z.string().optional().default(''),
    temporaryPassword: z.string().optional(),
    initialContract: z
      .object({
        title: z.string().min(2),
        fileName: z.string().min(3),
        mimeType: z.string().min(3),
        sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
        fileHeaderBase64: z.string().optional(),
        effectiveDate: z.string().optional(),
        expiryDate: z.string().optional(),
        notes: z.string().optional(),
      })
      .optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please double-check all required enterprise fields before submitting.', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const resolvedLegalEntityType =
    d.legalEntityType?.trim() || (d.type === 'holding_group' ? 'Holding Group' : 'Private Limited Company (PLC)');
  const fallbackIndRow = db.prepare('SELECT id FROM industries ORDER BY sort_order ASC LIMIT 1').get() as any;
  const resolvedIndustryId = d.primaryIndustryId || fallbackIndRow?.id || 'ind-prof';
  const cleanedSocials: Record<string, string> = {};
  if (d.socialLinks) {
    for (const [k, v] of Object.entries(d.socialLinks)) {
      if (typeof v === 'string' && v.trim()) {
        cleanedSocials[k] = v.trim();
      }
    }
  }
  const plan = db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get(d.planId) as any;
  if (!plan) {
    res.status(400).json({ error: 'Selected subscription plan does not exist.' });
    return;
  }

  // Enforce capacity against subscription plan entitlements
  if (d.type === 'holding_group') {
    if (d.maxBrands > plan.max_brands) {
      res.status(400).json({
        error: `Configured brand capacity (${d.maxBrands}) exceeds ${plan.name} plan entitlement (${plan.max_brands}).`,
      });
      return;
    }
    if (d.initialBrands.length > d.maxBrands) {
      res.status(400).json({
        error: `Cannot initialize ${d.initialBrands.length} brands when maximum capacity is ${d.maxBrands}.`,
      });
      return;
    }
  } else {
    if (d.maxBranches > plan.max_branches) {
      res.status(400).json({
        error: `Configured branch capacity (${d.maxBranches}) exceeds ${plan.name} plan entitlement (${plan.max_branches}).`,
      });
      return;
    }
    if (d.initialBrands.length > 1) {
      res.status(400).json({ error: 'Single Enterprises can only have one primary brand.' });
      return;
    }
  }

  const shouldAssignAdmin = Boolean(
    d.assignHeadOfficeAdmin || (d.headOfficeAdminName.trim().length >= 2 && d.headOfficeAdminEmail.includes('@'))
  );
  if (shouldAssignAdmin) {
    if (d.headOfficeAdminName.trim().length < 2 || !d.headOfficeAdminEmail.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid Head Office administrator name and email.' });
      return;
    }
    const existingUser = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(d.headOfficeAdminEmail.toLowerCase().trim()) as any;
    if (existingUser) {
      res.status(409).json({ error: 'An administrator account with this Head Office email already exists.' });
      return;
    }
  }

  const now = new Date().toISOString();
  const entId = `ent-${crypto.randomBytes(4).toString('hex')}`;
  const prefix = d.type === 'holding_group' ? 'ENT-HG' : 'ENT-SE';
  const countNum = (db.prepare('SELECT COUNT(*) as c FROM enterprises').get() as any).c + 1;
  const code = `${prefix}-${String(countNum).padStart(3, '0')}`;
  const tempPassword = d.temporaryPassword?.trim() || generateTemporaryPassword();
  const adminUserId = `usr-${crypto.randomBytes(5).toString('hex')}`;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO enterprises (
        id, code, legal_name, display_name, type, legal_entity_type, logo_url, social_links_json, head_office_name,
        primary_industry_id, subcategory_id, primary_category,
        country, city, address, relative_location, latitude, longitude, website, contact_email, contact_phone,
        description, status, max_brands, max_branches, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
    ).run(
      entId,
      code,
      d.legalName,
      d.displayName,
      d.type,
      resolvedLegalEntityType,
      d.logoUrl || null,
      JSON.stringify(cleanedSocials),
      d.headOfficeName,
      resolvedIndustryId,
      d.subcategoryId || null,
      d.primaryCategory?.trim() || resolvedLegalEntityType,
      d.country,
      d.city,
      d.address,
      d.relativeLocation || '',
      d.latitude ?? null,
      d.longitude ?? null,
      d.website,
      d.contactEmail,
      d.contactPhone,
      d.description,
      d.type === 'holding_group' ? d.maxBrands : 1,
      d.type === 'single_enterprise' ? d.maxBranches : 0,
      now,
      now
    );

    const renewal = new Date();
    renewal.setDate(renewal.getDate() + (d.billingCycle === 'annual' ? 365 : 30));
    db.prepare(
      `INSERT INTO subscriptions (
        id, enterprise_id, plan_id, billing_cycle, status, start_date, renewal_date,
        max_brands_entitlement, max_branches_entitlement, included_modules_json, amount_usd, last_invoice_number
      ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `sub-${entId}`,
      entId,
      plan.id,
      d.billingCycle,
      now,
      renewal.toISOString(),
      plan.max_brands,
      plan.max_branches,
      plan.included_modules_json,
      d.billingCycle === 'annual' ? plan.annual_price_usd : plan.monthly_price_usd,
      `INV-2026-${String(2000 + countNum)}`
    );

    // Create initial primary brands as Draft (Section 5.5)
    let firstBrandId: string | null = null;
    for (const ib of d.initialBrands) {
      const bId = `brand-${crypto.randomBytes(4).toString('hex')}`;
      if (!firstBrandId) firstBrandId = bId;

      let brandIndRow = ib.industryId
        ? (db.prepare('SELECT id, name FROM industries WHERE id = ?').get(ib.industryId) as any)
        : null;
      if (!brandIndRow && ib.category) {
        brandIndRow = db
          .prepare('SELECT id, name FROM industries WHERE LOWER(name) = LOWER(?) LIMIT 1')
          .get(ib.category.trim()) as any;
      }
      const brandIndustryId = brandIndRow?.id || resolvedIndustryId;

      let brandSubcategoryId: string | null = null;
      if (ib.subcategoryId) {
        const subRow = db
          .prepare('SELECT id FROM industry_subcategories WHERE id = ? AND industry_id = ?')
          .get(ib.subcategoryId, brandIndustryId) as any;
        if (subRow) brandSubcategoryId = subRow.id;
      }

      const brandCategoryLabel = (ib.category && ib.category.trim()) || brandIndRow?.name || resolvedLegalEntityType;

      db.prepare(
        `INSERT INTO brands (
          id, enterprise_id, name, category, industry_id, subcategory_id, description,
          contact_email, contact_phone, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
      ).run(
        bId,
        entId,
        ib.name,
        brandCategoryLabel,
        brandIndustryId,
        brandSubcategoryId,
        ib.description || '',
        d.contactEmail,
        d.contactPhone,
        now,
        now
      );
    }

    if (shouldAssignAdmin) {
      // Create Head Office Administrator invitation with hashed temporary credential
      db.prepare(
        `INSERT INTO users (
          id, email, full_name, job_title, account_status, invitation_status, created_at
        ) VALUES (?, ?, ?, ?, 'pending_activation', 'pending', ?)`
      ).run(adminUserId, d.headOfficeAdminEmail.toLowerCase().trim(), d.headOfficeAdminName.trim(), `${d.displayName} Head Office Admin`, now);

      db.prepare('INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, 0, 0, ?)').run(
        adminUserId,
        now
      );

      db.prepare(
        `INSERT INTO role_assignments (
          id, user_id, role, scope_type, scope_id, scope_name,
          enterprise_id, brand_id, permissions_json, status, created_at
        ) VALUES (?, ?, 'enterprise_head_office_admin', 'enterprise', ?, ?, ?, ?, ?, 'active', ?)`
      ).run(
        `asg-${crypto.randomBytes(4).toString('hex')}`,
        adminUserId,
        entId,
        d.headOfficeName,
        entId,
        d.type === 'single_enterprise' ? firstBrandId : null,
        JSON.stringify(ROLE_DEFAULT_PERMISSIONS.enterprise_head_office_admin),
        now
      );

      const tempExp = new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString();
      db.prepare(
        `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, adminUserId, hashSecret(tempPassword), tempExp, req.auth!.user.id, now);
    }

    // Store Version 1 Enterprise Contract automatically from Enterprise Creation
    const contractGroupId = `cg-${entId}`;
    const cTitle = d.initialContract?.title?.trim() || `${d.displayName} — Master Enterprise Contract`;
    const cFile = d.initialContract?.fileName
      ? path.basename(d.initialContract.fileName)
      : `${d.displayName.replace(/[^a-zA-Z0-9]+/g, '_')}_Master_Contract_v1.pdf`;
    const cMime = d.initialContract?.mimeType || 'application/pdf';
    const cSize = d.initialContract?.sizeBytes || 512000;
    const cEffective = d.initialContract?.effectiveDate || now;
    const cExpiry = d.initialContract?.expiryDate || renewal.toISOString();
    const cNotes =
      d.initialContract?.notes?.trim() ||
      `Initial Version 1 Master Enterprise Contract uploaded during ${d.displayName} enterprise creation (${plan.name} plan).`;
    db.prepare(
      `INSERT INTO documents (
        id, enterprise_id, title, file_name, mime_type, size_bytes, category,
        uploaded_by_name, archived, content_preview,
        contract_group_id, version, contract_status, effective_date, expiry_date, parent_document_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Enterprise Contract', ?, 0, ?, ?, 1, 'active', ?, ?, NULL, ?)`
    ).run(
      `doc-${crypto.randomBytes(4).toString('hex')}`,
      entId,
      cTitle,
      cFile,
      cMime,
      cSize,
      req.auth!.user.fullName,
      cNotes,
      contractGroupId,
      cEffective,
      cExpiry,
      now
    );
  })();

  const created = mapEnterpriseRow(db.prepare('SELECT * FROM enterprises WHERE id = ?').get(entId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'enterprise.create',
    resource: 'Enterprise',
    resourceId: entId,
    enterpriseId: entId,
    enterpriseName: created.displayName,
    after: { code: created.code, type: created.type, initialBrands: d.initialBrands.map((b) => b.name) },
    ipAddress: getClientIp(req),
  });
  if (shouldAssignAdmin) {
    queueEmailNotification(
      d.headOfficeAdminEmail.toLowerCase().trim(),
      'administrator_invitation',
      `Invitation to manage ${d.headOfficeName} on Meridian Enterprise`
    );
  }

  const responsePayload = {
    enterprise: created,
    headOfficeInvitation: shouldAssignAdmin
      ? {
          adminName: d.headOfficeAdminName.trim(),
          adminEmail: d.headOfficeAdminEmail.toLowerCase().trim(),
          temporaryCredential: tempPassword,
          note: 'Store or deliver securely now. This one-time credential cannot be retrieved again.',
        }
      : null,
  };

  if (idemKey) {
    db.prepare('INSERT OR REPLACE INTO idempotency_keys (key, response_json, created_at) VALUES (?, ?, ?)').run(
      idemKey,
      JSON.stringify(responsePayload),
      now
    );
  }

  res.status(201).json(responsePayload);
});

apiRouter.get('/enterprises/:enterpriseId', requireAuth, (req, res) => {
  const { enterpriseId } = req.params;
  const auth = req.auth!;
  const hasBranchAccessInEnterprise = auth.user.assignments.some(
    (a) => a.scopeType === 'branch' && a.enterpriseId === enterpriseId
  );
  if (!canAccessEnterprise(auth, enterpriseId) && !hasBranchAccessInEnterprise) {
    recordAuditLog({
      actorId: auth.user.id,
      actorName: auth.user.fullName,
      actorRole: auth.user.primaryAssignment?.role || 'user',
      action: 'enterprise.view',
      resource: 'Enterprise',
      resourceId: enterpriseId,
      result: 'denied',
      ipAddress: getClientIp(req),
    });
    res.status(403).json({ error: 'Access denied. You do not have permission to view this enterprise.' });
    return;
  }

  const row = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!row) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }

  const enterprise = mapEnterpriseRow(row);
  const brands = (db.prepare(`SELECT * FROM brands WHERE enterprise_id = ? AND status != 'archived' ORDER BY CASE WHEN branch_id IS NULL THEN 0 ELSE 1 END ASC, created_at ASC`).all(enterpriseId) as any[]).map(mapBrandRow);
  const branches = (db.prepare(`SELECT * FROM branches WHERE enterprise_id = ? AND status != 'archived' ORDER BY is_headquarters DESC, name ASC`).all(enterpriseId) as any[]).map(mapBranchRow);
  const listings = (
    db
      .prepare(
        `SELECT * FROM listings WHERE enterprise_id = ? AND owner_type = 'owned' AND status != 'archived' ORDER BY created_at DESC`
      )
      .all(enterpriseId) as any[]
  ).map(mapListingRow);

  const linkedRequests = db
    .prepare(
      `SELECT lr.*, l.name as listing_name, l.independent_owner_name, l.category as business_category,
              l.contact_email, l.contact_phone, b.name as target_brand_name, e.display_name as target_enterprise_name
       FROM linking_requests lr
       JOIN listings l ON l.id = lr.listing_id
       JOIN brands b ON b.id = lr.target_brand_id
       JOIN enterprises e ON e.id = lr.target_enterprise_id
       WHERE lr.target_enterprise_id = ?
       ORDER BY lr.created_at DESC`
    )
    .all(enterpriseId)
    .map((r: any) => ({
      id: r.id,
      listingId: r.listing_id,
      listingName: r.listing_name,
      independentOwnerName: r.independent_owner_name || 'Independent Entity',
      businessCategory: r.business_category,
      contactEmail: r.contact_email,
      contactPhone: r.contact_phone,
      targetBrandId: r.target_brand_id,
      targetBrandName: r.target_brand_name,
      targetEnterpriseId: r.target_enterprise_id,
      targetEnterpriseName: r.target_enterprise_name,
      requestedRelationship: r.requested_relationship,
      requestedDataVisibility: JSON.parse(r.requested_data_visibility_json || '[]'),
      requestedPermissions: JSON.parse(r.requested_permissions_json || '[]'),
      status: r.status,
      decisionReason: r.decision_reason,
      decidedByName: r.decided_by_name,
      decidedAt: r.decided_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

  const subscription = db
    .prepare(
      `SELECT s.*, p.name as plan_name FROM subscriptions s
       JOIN subscription_plans p ON p.id = s.plan_id WHERE s.enterprise_id = ?`
    )
    .get(enterpriseId) as any;

  const documents = db
    .prepare(`SELECT * FROM documents WHERE enterprise_id = ? AND archived = 0 ORDER BY created_at DESC`)
    .all(enterpriseId)
    .map((d: any) => ({
      id: d.id,
      enterpriseId: d.enterprise_id,
      enterpriseName: enterprise.displayName,
      brandId: d.brand_id,
      branchId: d.branch_id,
      title: d.title,
      fileName: d.file_name,
      mimeType: d.mime_type,
      sizeBytes: d.size_bytes,
      category: d.category,
      uploadedByName: d.uploaded_by_name,
      archived: Boolean(d.archived),
      contentPreview: d.content_preview,
      contractGroupId: d.contract_group_id || null,
      version: d.version || 1,
      contractStatus: d.contract_status || 'active',
      effectiveDate: d.effective_date || null,
      expiryDate: d.expiry_date || null,
      parentDocumentId: d.parent_document_id || null,
      createdAt: d.created_at,
    }));

  const activities = db
    .prepare(`SELECT * FROM activity_logs WHERE enterprise_id = ? ORDER BY created_at DESC LIMIT 25`)
    .all(enterpriseId)
    .map((a: any) => ({
      id: a.id,
      scopeType: a.scope_type,
      scopeId: a.scope_id,
      enterpriseId: a.enterprise_id,
      brandId: a.brand_id,
      listingId: a.listing_id,
      actorName: a.actor_name,
      activity: a.activity,
      affectedResource: a.affected_resource,
      outcome: a.outcome,
      createdAt: a.created_at,
    }));

  const adminUsers = db
    .prepare(
      `SELECT DISTINCT u.id FROM users u
       JOIN role_assignments ra ON ra.user_id = u.id
       WHERE ra.enterprise_id = ? AND ra.status = 'active'`
    )
    .all(enterpriseId)
    .map((r: any) => loadUserProfile(r.id))
    .filter(Boolean);

  res.json({
    enterprise,
    brands,
    branches,
    listings,
    linkedRequests,
    subscription: subscription
      ? {
          id: subscription.id,
          enterpriseId: subscription.enterprise_id,
          enterpriseName: enterprise.displayName,
          enterpriseType: enterprise.type,
          planId: subscription.plan_id,
          planName: subscription.plan_name,
          billingCycle: subscription.billing_cycle,
          status: subscription.status,
          startDate: subscription.start_date,
          renewalDate: subscription.renewal_date,
          maxBrandsEntitlement: subscription.max_brands_entitlement,
          maxBranchesEntitlement: subscription.max_branches_entitlement,
          brandsUsed: enterprise.brandsUsed,
          branchesUsed: enterprise.branchesUsed,
          maxBrandsConfigured: enterprise.maxBrands,
          maxBranchesConfigured: enterprise.maxBranches,
          includedModules: JSON.parse(subscription.included_modules_json || '[]'),
          amountUsd: subscription.amount_usd,
          lastInvoiceNumber: subscription.last_invoice_number,
        }
      : null,
    documents,
    activities,
    administrators: adminUsers,
  });
});

apiRouter.patch('/enterprises/:enterpriseId', requireAuth, requirePermission('enterprise.update'), (req, res) => {
  const { enterpriseId } = req.params;
  if (!canAccessEnterprise(req.auth!, enterpriseId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }

  const schema = z.object({
    displayName: z.string().min(2).optional(),
    legalName: z.string().min(2).optional(),
    legalEntityType: z.string().min(2).max(120).optional(),
    logoUrl: z
      .string()
      .max(2_800_000)
      .refine(
        (v) =>
          v === '' ||
          /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) ||
          /^https?:\/\/.+/.test(v),
        { message: 'Logo must be a valid PNG, JPG, WebP, or GIF image.' }
      )
      .nullable()
      .optional(),
    socialLinks: z
      .object({
        linkedin: z.string().max(300).optional(),
        instagram: z.string().max(300).optional(),
        facebook: z.string().max(300).optional(),
        x: z.string().max(300).optional(),
        tiktok: z.string().max(300).optional(),
        youtube: z.string().max(300).optional(),
      })
      .optional(),
    city: z.string().min(2).optional(),
    address: z.string().min(2).optional(),
    relativeLocation: z.string().optional(),
    latitude: z.number().nullable().optional(),
    longitude: z.number().nullable().optional(),
    website: z.string().optional(),
    contactEmail: z.string().email().optional(),
    contactPhone: z.string().min(4).optional(),
    description: z.string().optional(),
    maxBrands: z.number().int().min(1).max(50).optional(),
    maxBranches: z.number().int().min(0).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid enterprise update payload.' });
    return;
  }

  const d = parsed.data;
  // Only Super Admin may modify capacity ceilings
  const maxBrands = req.auth!.isSuperAdmin && d.maxBrands !== undefined ? d.maxBrands : existing.max_brands;
  const maxBranches = req.auth!.isSuperAdmin && d.maxBranches !== undefined ? d.maxBranches : existing.max_branches;

  db.prepare(
    `UPDATE enterprises SET
      display_name = ?, legal_name = ?, legal_entity_type = ?, logo_url = ?, social_links_json = ?,
      city = ?, address = ?, relative_location = ?, latitude = ?, longitude = ?, website = ?,
      contact_email = ?, contact_phone = ?, description = ?, max_brands = ?, max_branches = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.displayName ?? existing.display_name,
    d.legalName ?? existing.legal_name,
    d.legalEntityType ?? existing.legal_entity_type,
    d.logoUrl !== undefined ? d.logoUrl || null : existing.logo_url,
    d.socialLinks !== undefined ? JSON.stringify(d.socialLinks) : existing.social_links_json,
    d.city ?? existing.city,
    d.address ?? existing.address,
    d.relativeLocation !== undefined ? d.relativeLocation : existing.relative_location || '',
    d.latitude !== undefined ? d.latitude : existing.latitude ?? null,
    d.longitude !== undefined ? d.longitude : existing.longitude ?? null,
    d.website ?? existing.website,
    d.contactEmail ?? existing.contact_email,
    d.contactPhone ?? existing.contact_phone,
    d.description ?? existing.description,
    maxBrands,
    maxBranches,
    new Date().toISOString(),
    enterpriseId
  );

  const updated = mapEnterpriseRow(db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'enterprise.update',
    resource: 'Enterprise',
    resourceId: enterpriseId,
    enterpriseId,
    enterpriseName: updated.displayName,
    before: { displayName: existing.display_name, city: existing.city },
    after: { displayName: updated.displayName, city: updated.city },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'enterprise',
    scopeId: enterpriseId,
    enterpriseId,
    actorName: req.auth!.user.fullName,
    activity: `Updated enterprise profile for ${updated.displayName}`,
    affectedResource: updated.displayName,
  });

  res.json({ enterprise: updated });
});

apiRouter.post('/enterprises/:enterpriseId/suspend', requireAuth, requirePermission('enterprise.suspend'), (req, res) => {
  const { enterpriseId } = req.params;
  const parsed = z.object({ reason: z.string().min(6) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'A suspension reason of at least 6 characters is required.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }
  db.prepare(`UPDATE enterprises SET status = 'suspended', suspension_reason = ?, updated_at = ? WHERE id = ?`).run(
    parsed.data.reason,
    new Date().toISOString(),
    enterpriseId
  );
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'enterprise.suspend',
    resource: 'Enterprise',
    resourceId: enterpriseId,
    enterpriseId,
    enterpriseName: existing.display_name,
    before: { status: existing.status },
    after: { status: 'suspended', reason: parsed.data.reason },
    ipAddress: getClientIp(req),
  });
  res.json({ enterprise: mapEnterpriseRow(db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId)) });
});

apiRouter.post('/enterprises/:enterpriseId/restore', requireAuth, requirePermission('enterprise.restore'), (req, res) => {
  const { enterpriseId } = req.params;
  const existing = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }
  db.prepare(`UPDATE enterprises SET status = 'active', suspension_reason = NULL, updated_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    enterpriseId
  );
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'enterprise.restore',
    resource: 'Enterprise',
    resourceId: enterpriseId,
    enterpriseId,
    enterpriseName: existing.display_name,
    before: { status: existing.status },
    after: { status: 'active' },
    ipAddress: getClientIp(req),
  });
  res.json({ enterprise: mapEnterpriseRow(db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId)) });
});

apiRouter.post('/enterprises/:enterpriseId/archive', requireAuth, requirePermission('enterprise.archive'), (req, res) => {
  const { enterpriseId } = req.params;
  const parsed = z
    .object({
      reason: z.string().min(6),
      confirmName: z.string().min(1),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Reason and exact enterprise display name confirmation are required.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }
  if (parsed.data.confirmName.trim() !== existing.display_name) {
    res.status(400).json({ error: `Confirmation name must exactly match "${existing.display_name}".` });
    return;
  }
  db.prepare(`UPDATE enterprises SET status = 'archived', suspension_reason = ?, updated_at = ? WHERE id = ?`).run(
    parsed.data.reason,
    new Date().toISOString(),
    enterpriseId
  );
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'enterprise.archive',
    resource: 'Enterprise',
    resourceId: enterpriseId,
    enterpriseId,
    enterpriseName: existing.display_name,
    before: { status: existing.status },
    after: { status: 'archived', reason: parsed.data.reason },
    ipAddress: getClientIp(req),
  });
  res.json({ enterprise: mapEnterpriseRow(db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId)) });
});

// ============================================================
// INDUSTRIES DIRECTORY (SUPER ADMIN MANAGEMENT + FILTERED TABLES)
// ============================================================

apiRouter.get('/industries', requireAuth, (_req, res) => {
  const inds = db.prepare('SELECT * FROM industries WHERE archived = 0 ORDER BY sort_order ASC, name ASC').all() as any[];
  const result = inds.map((ind) => {
    const subs = db
      .prepare('SELECT * FROM industry_subcategories WHERE industry_id = ? AND archived = 0 ORDER BY sort_order ASC')
      .all(ind.id) as any[];
    const entCount = (
      db
        .prepare(`SELECT COUNT(*) as c FROM enterprises WHERE primary_industry_id = ? AND status != 'archived'`)
        .get(ind.id) as any
    ).c;

    return {
      id: ind.id,
      name: ind.name,
      description: ind.description,
      sortOrder: ind.sort_order,
      archived: Boolean(ind.archived),
      enterpriseCount: entCount,
      subcategories: subs.map((s) => ({
        id: s.id,
        industryId: s.industry_id,
        name: s.name,
        sortOrder: s.sort_order,
        archived: Boolean(s.archived),
        enterpriseCount: (
          db
            .prepare(`SELECT COUNT(*) as c FROM enterprises WHERE subcategory_id = ? AND status != 'archived'`)
            .get(s.id) as any
        ).c,
      })),
    };
  });
  res.json({ items: result });
});

apiRouter.post('/industries', requireAuth, requirePermission('industry.manage'), (req, res) => {
  const parsed = z
    .object({
      name: z.string().min(2),
      description: z.string().optional().default(''),
      subcategories: z.array(z.string().min(2)).optional().default([]),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Industry name is required.' });
    return;
  }
  const id = `ind-${crypto.randomBytes(4).toString('hex')}`;
  const maxOrder = ((db.prepare('SELECT MAX(sort_order) as m FROM industries').get() as any)?.m || 0) + 1;
  db.transaction(() => {
    db.prepare('INSERT INTO industries (id, name, description, sort_order, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      id,
      parsed.data.name,
      parsed.data.description,
      maxOrder,
      new Date().toISOString()
    );
    parsed.data.subcategories.forEach((subName, idx) => {
      db.prepare('INSERT INTO industry_subcategories (id, industry_id, name, sort_order, archived) VALUES (?, ?, ?, ?, 0)').run(
        `${id}-sub-${idx + 1}`,
        id,
        subName,
        idx + 1
      );
    });
  })();
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'industry.create',
    resource: 'Industry',
    resourceId: id,
    after: { name: parsed.data.name },
    ipAddress: getClientIp(req),
  });
  res.status(201).json({ id, name: parsed.data.name });
});

apiRouter.patch('/industries/:industryId', requireAuth, requirePermission('industry.manage'), (req, res) => {
  const { industryId } = req.params;
  const existing = db.prepare('SELECT * FROM industries WHERE id = ?').get(industryId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Industry not found.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      description: z.string().optional(),
      sortOrder: z.number().int().min(1).optional(),
      archived: z.boolean().optional(),
      newSubcategory: z.string().min(2).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid industry update.' });
    return;
  }
  const d = parsed.data;
  db.prepare('UPDATE industries SET name = ?, description = ?, sort_order = ?, archived = ? WHERE id = ?').run(
    d.name ?? existing.name,
    d.description ?? existing.description,
    d.sortOrder ?? existing.sort_order,
    d.archived !== undefined ? (d.archived ? 1 : 0) : existing.archived,
    industryId
  );
  if (d.newSubcategory) {
    const count = (db.prepare('SELECT COUNT(*) as c FROM industry_subcategories WHERE industry_id = ?').get(industryId) as any).c;
    db.prepare('INSERT INTO industry_subcategories (id, industry_id, name, sort_order, archived) VALUES (?, ?, ?, ?, 0)').run(
      `${industryId}-sub-${crypto.randomBytes(3).toString('hex')}`,
      industryId,
      d.newSubcategory,
      count + 1
    );
  }
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'industry.update',
    resource: 'Industry',
    resourceId: industryId,
    after: d,
    ipAddress: getClientIp(req),
  });
  res.json({ success: true });
});

// ============================================================
// BRANDS (HOLDING GROUP & BRAND ADMIN WORKSPACES)
// ============================================================

apiRouter.get('/brands/:brandId', requireAuth, (req, res) => {
  const { brandId } = req.params;
  if (!canAccessBrand(req.auth!, brandId)) {
    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: req.auth!.user.primaryAssignment?.role || 'user',
      action: 'brand.view',
      resource: 'Brand',
      resourceId: brandId,
      result: 'denied',
      ipAddress: getClientIp(req),
    });
    res.status(403).json({ error: 'Access denied. You are not authorized to access this brand.' });
    return;
  }
  const row = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
  if (!row) {
    res.status(404).json({ error: 'Brand not found.' });
    return;
  }

  const brand = mapBrandRow(row);
  const ownedListings = (
    db
      .prepare(`SELECT * FROM listings WHERE brand_id = ? AND owner_type = 'owned' AND status != 'archived' ORDER BY created_at DESC`)
      .all(brandId) as any[]
  ).map(mapListingRow);

  const linkedBusinesses = db
    .prepare(
      `SELECT lr.id as rel_id, lr.relationship_type, lr.approved_permissions_json, lr.status as rel_status, lr.created_at as linked_at,
              l.*
       FROM listing_relationships lr
       JOIN listings l ON l.id = lr.listing_id
       WHERE lr.target_brand_id = ? AND lr.status = 'approved'
       ORDER BY lr.created_at DESC`
    )
    .all(brandId)
    .map((r: any) => ({
      relationshipId: r.rel_id,
      relationshipType: r.relationship_type,
      approvedPermissions: JSON.parse(r.approved_permissions_json || '[]'),
      linkedAt: r.linked_at,
      listing: mapListingRow(r),
    }));

  const linkingRequests = db
    .prepare(
      `SELECT lr.*, l.name as listing_name, l.independent_owner_name, l.category as business_category,
              l.contact_email, l.contact_phone, b.name as target_brand_name, e.display_name as target_enterprise_name
       FROM linking_requests lr
       JOIN listings l ON l.id = lr.listing_id
       JOIN brands b ON b.id = lr.target_brand_id
       JOIN enterprises e ON e.id = lr.target_enterprise_id
       WHERE lr.target_brand_id = ?
       ORDER BY lr.created_at DESC`
    )
    .all(brandId)
    .map((r: any) => ({
      id: r.id,
      listingId: r.listing_id,
      listingName: r.listing_name,
      independentOwnerName: r.independent_owner_name || 'Independent Entity',
      businessCategory: r.business_category,
      contactEmail: r.contact_email,
      contactPhone: r.contact_phone,
      targetBrandId: r.target_brand_id,
      targetBrandName: r.target_brand_name,
      targetEnterpriseId: r.target_enterprise_id,
      targetEnterpriseName: r.target_enterprise_name,
      requestedRelationship: r.requested_relationship,
      requestedDataVisibility: JSON.parse(r.requested_data_visibility_json || '[]'),
      requestedPermissions: JSON.parse(r.requested_permissions_json || '[]'),
      status: r.status,
      decisionReason: r.decision_reason,
      decidedByName: r.decided_by_name,
      decidedAt: r.decided_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

  const managers = db
    .prepare(
      `SELECT DISTINCT u.id FROM users u
       JOIN role_assignments ra ON ra.user_id = u.id
       WHERE ra.brand_id = ? AND ra.status = 'active'`
    )
    .all(brandId)
    .map((r: any) => loadUserProfile(r.id))
    .filter(Boolean);

  const activities = db
    .prepare(`SELECT * FROM activity_logs WHERE brand_id = ? ORDER BY created_at DESC LIMIT 25`)
    .all(brandId)
    .map((a: any) => ({
      id: a.id,
      scopeType: a.scope_type,
      scopeId: a.scope_id,
      enterpriseId: a.enterprise_id,
      brandId: a.brand_id,
      listingId: a.listing_id,
      actorName: a.actor_name,
      activity: a.activity,
      affectedResource: a.affected_resource,
      outcome: a.outcome,
      createdAt: a.created_at,
    }));

  res.json({
    brand,
    ownedListings,
    linkedBusinesses,
    linkingRequests,
    managers,
    activities,
  });
});

apiRouter.post('/enterprises/:enterpriseId/brands', requireAuth, requirePermission('brand.create'), (req, res) => {
  const { enterpriseId } = req.params;
  if (!canAccessEnterprise(req.auth!, enterpriseId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const ent = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!ent) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }
  if (ent.status === 'suspended' || ent.status === 'archived') {
    res.status(403).json({ error: `Cannot create brands while enterprise is ${ent.status}.` });
    return;
  }
  if (ent.type === 'single_enterprise') {
    res.status(400).json({ error: 'Single Enterprises are limited to one primary brand. Create branches under the brand instead.' });
    return;
  }

  const sub = db.prepare('SELECT max_brands_entitlement FROM subscriptions WHERE enterprise_id = ?').get(enterpriseId) as any;
  const activeCount = (
    db.prepare(`SELECT COUNT(*) as c FROM brands WHERE enterprise_id = ? AND status != 'archived'`).get(enterpriseId) as any
  ).c;
  const effectiveCap = Math.min(ent.max_brands, sub?.max_brands_entitlement ?? ent.max_brands);
  if (activeCount >= effectiveCap) {
    res.status(409).json({
      error: `Brand capacity reached (${activeCount}/${effectiveCap}). Request a capacity or subscription increase to add more brands.`,
    });
    return;
  }

  const parsed = z
    .object({
      name: z.string().min(2),
      category: z.string().min(2),
      industryId: z.string().optional(),
      description: z.string().optional().default(''),
      website: z.string().optional().default(''),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Brand name and category are required.' });
    return;
  }

  const now = new Date().toISOString();
  const brandId = `brand-${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(
    `INSERT INTO brands (
      id, enterprise_id, name, category, industry_id, description, website, contact_email, contact_phone, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
  ).run(
    brandId,
    enterpriseId,
    parsed.data.name,
    parsed.data.category,
    parsed.data.industryId || ent.primary_industry_id,
    parsed.data.description,
    parsed.data.website,
    parsed.data.contactEmail || ent.contact_email,
    parsed.data.contactPhone || ent.contact_phone,
    now,
    now
  );

  const created = mapBrandRow(db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'brand.create',
    resource: 'Brand',
    resourceId: brandId,
    enterpriseId,
    enterpriseName: ent.display_name,
    after: { name: created.name, status: 'draft' },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'enterprise',
    scopeId: enterpriseId,
    enterpriseId,
    brandId,
    actorName: req.auth!.user.fullName,
    activity: `Initialized draft primary brand ${created.name}`,
    affectedResource: created.name,
  });

  res.status(201).json({ brand: created });
});

apiRouter.patch('/brands/:brandId', requireAuth, requirePermission('brand.update'), (req, res) => {
  const { brandId } = req.params;
  if (!canAccessBrand(req.auth!, brandId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Brand not found.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      category: z.string().min(2).optional(),
      industryId: z.string().optional(),
      description: z.string().optional(),
      website: z.string().optional(),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().optional(),
      status: z.enum(['active', 'draft', 'archived']).optional(),
      assignedAdminId: z.string().nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid brand update fields.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE brands SET
      name = ?, category = ?, industry_id = ?, description = ?, website = ?,
      contact_email = ?, contact_phone = ?, status = ?, assigned_admin_id = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.name ?? existing.name,
    d.category ?? existing.category,
    d.industryId ?? existing.industry_id,
    d.description ?? existing.description,
    d.website ?? existing.website,
    d.contactEmail ?? existing.contact_email,
    d.contactPhone ?? existing.contact_phone,
    d.status ?? existing.status,
    d.assignedAdminId !== undefined ? d.assignedAdminId : existing.assigned_admin_id,
    new Date().toISOString(),
    brandId
  );

  const updated = mapBrandRow(db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: d.status === 'active' && existing.status === 'draft' ? 'brand.activate' : 'brand.update',
    resource: 'Brand',
    resourceId: brandId,
    enterpriseId: existing.enterprise_id,
    before: { name: existing.name, status: existing.status },
    after: { name: updated.name, status: updated.status },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'brand',
    scopeId: brandId,
    enterpriseId: existing.enterprise_id,
    brandId,
    actorName: req.auth!.user.fullName,
    activity:
      d.status === 'active' && existing.status === 'draft'
        ? `Activated primary brand ${updated.name}`
        : `Updated brand profile for ${updated.name}`,
    affectedResource: updated.name,
  });

  res.json({ brand: updated });
});

// ============================================================
// OWNED LISTINGS & INDEPENDENT LINKED BUSINESSES
// ============================================================

apiRouter.post('/brands/:brandId/listings', requireAuth, requirePermission('listing.create'), (req, res) => {
  const { brandId } = req.params;
  if (!canAccessBrand(req.auth!, brandId)) {
    res.status(403).json({ error: 'Access denied to this brand.' });
    return;
  }
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(brandId) as any;
  if (!brand) {
    res.status(404).json({ error: 'Brand not found.' });
    return;
  }

  const parsed = z
    .object({
      name: z.string().min(2),
      category: z.string().min(2),
      description: z.string().optional().default(''),
      location: z.string().min(2),
      relativeLocation: z.string().optional().default(''),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      contactEmail: z.string().email(),
      contactPhone: z.string().min(4),
      enabledModules: z.array(z.string()).default([]),
      managerId: z.string().nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required listing fields.' });
    return;
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const listId = `list-${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(
    `INSERT INTO listings (
      id, brand_id, enterprise_id, owner_type, independent_owner_name,
      name, category, description, location, relative_location, latitude, longitude, contact_email, contact_phone,
      status, enabled_modules_json, manager_id, created_at, updated_at
    ) VALUES (?, ?, ?, 'owned', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
  ).run(
    listId,
    brandId,
    brand.enterprise_id,
    d.name,
    d.category,
    d.description,
    d.location,
    d.relativeLocation || '',
    d.latitude ?? null,
    d.longitude ?? null,
    d.contactEmail,
    d.contactPhone,
    JSON.stringify(d.enabledModules),
    d.managerId ?? null,
    now,
    now
  );

  const created = mapListingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(listId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'brand_admin',
    action: 'listing.create',
    resource: 'Listing',
    resourceId: listId,
    enterpriseId: brand.enterprise_id,
    after: { name: created.name, ownerType: 'owned', brandName: brand.name },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'brand',
    scopeId: brandId,
    enterpriseId: brand.enterprise_id,
    brandId,
    listingId: listId,
    actorName: req.auth!.user.fullName,
    activity: `Created owned listing ${created.name} under ${brand.name}`,
    affectedResource: created.name,
  });

  res.status(201).json({ listing: created });
});

apiRouter.get('/listings/:listingId', requireAuth, (req, res) => {
  const { listingId } = req.params;
  if (!canAccessListing(req.auth!, listingId)) {
    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: req.auth!.user.primaryAssignment?.role || 'user',
      action: 'listing.view',
      resource: 'Listing',
      resourceId: listingId,
      result: 'denied',
      ipAddress: getClientIp(req),
    });
    res.status(403).json({ error: 'Access denied. You do not have permission to view this listing.' });
    return;
  }

  const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as any;
  if (!row) {
    res.status(404).json({ error: 'Listing not found.' });
    return;
  }

  const listing = mapListingRow(row);
  const relationships = db
    .prepare(
      `SELECT lr.*, b.name as brand_name, e.display_name as enterprise_name
       FROM listing_relationships lr
       JOIN brands b ON b.id = lr.target_brand_id
       JOIN enterprises e ON e.id = lr.target_enterprise_id
       WHERE lr.listing_id = ?`
    )
    .all(listingId)
    .map((r: any) => ({
      id: r.id,
      targetBrandId: r.target_brand_id,
      targetBrandName: r.brand_name,
      targetEnterpriseName: r.enterprise_name,
      relationshipType: r.relationship_type,
      approvedPermissions: JSON.parse(r.approved_permissions_json || '[]'),
      status: r.status,
      createdAt: r.created_at,
    }));

  const menus = db
    .prepare(`SELECT * FROM menus WHERE listing_id = ? AND status != 'archived' ORDER BY created_at ASC`)
    .all(listingId)
    .map((m: any) => ({
      id: m.id,
      listingId: m.listing_id,
      name: m.name,
      description: m.description,
      menuType: m.menu_type,
      availabilitySchedule: m.availability_schedule,
      startDate: m.start_date,
      endDate: m.end_date,
      status: m.status,
      itemCount: (db.prepare('SELECT COUNT(*) as c FROM menu_items WHERE menu_id = ?').get(m.id) as any).c,
      createdAt: m.created_at,
      updatedAt: m.updated_at,
    }));

  const categories = db
    .prepare(
      `SELECT mc.* FROM menu_categories mc
       JOIN menus m ON m.id = mc.menu_id
       WHERE m.listing_id = ? ORDER BY mc.sort_order ASC`
    )
    .all(listingId)
    .map((c: any) => ({
      id: c.id,
      menuId: c.menu_id,
      name: c.name,
      sortOrder: c.sort_order,
    }));

  const menuItems = db
    .prepare(
      `SELECT mi.*, mc.name as category_name FROM menu_items mi
       JOIN menu_categories mc ON mc.id = mi.category_id
       JOIN menus m ON m.id = mi.menu_id
       WHERE m.listing_id = ? ORDER BY mi.sort_order ASC`
    )
    .all(listingId)
    .map((i: any) => ({
      id: i.id,
      menuId: i.menu_id,
      categoryId: i.category_id,
      categoryName: i.category_name,
      name: i.name,
      description: i.description,
      price: i.price,
      currency: i.currency,
      imageUrl: i.image_url,
      available: Boolean(i.available),
      dietaryTags: JSON.parse(i.dietary_tags_json || '[]'),
      prepNotes: i.prep_notes,
      sortOrder: i.sort_order,
      updatedAt: i.updated_at,
    }));

  const reservations = db
    .prepare(`SELECT * FROM reservations WHERE listing_id = ? ORDER BY reservation_date ASC, reservation_time ASC`)
    .all(listingId)
    .map((r: any) => ({
      id: r.id,
      listingId: r.listing_id,
      guestName: r.guest_name,
      guestEmail: r.guest_email,
      guestPhone: r.guest_phone,
      partySize: r.party_size,
      reservationDate: r.reservation_date,
      reservationTime: r.reservation_time,
      tableNumber: r.table_number,
      status: r.status,
      specialRequests: r.special_requests,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

  let rawHours = db.prepare(`SELECT * FROM operating_hours WHERE listing_id = ?`).all(listingId) as any[];
  if (rawHours.length === 0) {
    const defaultDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const insertHour = db.prepare(
      `INSERT INTO operating_hours (id, listing_id, day_of_week, is_open, open_time, close_time, service_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    defaultDays.forEach((day, idx) => {
      insertHour.run(
        `hr-${listingId}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
        listingId,
        day,
        1,
        '09:00',
        '22:00',
        day === 'Saturday' || day === 'Sunday' ? 'Weekend service' : 'Standard service'
      );
    });
    rawHours = db.prepare(`SELECT * FROM operating_hours WHERE listing_id = ?`).all(listingId) as any[];
  }

  const operatingHours = rawHours.map((h: any) => ({
    id: h.id,
    listingId: h.listing_id,
    dayOfWeek: h.day_of_week,
    isOpen: Boolean(h.is_open),
    openTime: h.open_time,
    closeTime: h.close_time,
    serviceNotes: h.service_notes,
  }));

  const activities = db
    .prepare(`SELECT * FROM activity_logs WHERE listing_id = ? ORDER BY created_at DESC LIMIT 25`)
    .all(listingId)
    .map((a: any) => ({
      id: a.id,
      scopeType: a.scope_type,
      scopeId: a.scope_id,
      enterpriseId: a.enterprise_id,
      brandId: a.brand_id,
      listingId: a.listing_id,
      actorName: a.actor_name,
      activity: a.activity,
      affectedResource: a.affected_resource,
      outcome: a.outcome,
      createdAt: a.created_at,
    }));

  res.json({
    listing,
    relationships,
    menus,
    categories,
    menuItems,
    reservations,
    operatingHours,
    activities,
    canEdit: canMutateListing(req.auth!, listingId) && hasPermission(req.auth!, 'listing.update'),
  });
});

apiRouter.patch('/listings/:listingId', requireAuth, requirePermission('listing.update'), (req, res) => {
  const { listingId } = req.params;
  if (!canMutateListing(req.auth!, listingId)) {
    res.status(403).json({
      error: 'Access denied. Linked businesses retain independent ownership and cannot be altered by external brand admins.',
    });
    return;
  }
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Listing not found.' });
    return;
  }

  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      category: z.string().min(2).optional(),
      description: z.string().optional(),
      location: z.string().optional(),
      relativeLocation: z.string().optional(),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().optional(),
      status: z.enum(['active', 'draft', 'suspended', 'archived']).optional(),
      enabledModules: z.array(z.string()).optional(),
      managerId: z.string().nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid listing update fields.' });
    return;
  }

  const d = parsed.data;
  db.prepare(
    `UPDATE listings SET
      name = ?, category = ?, description = ?, location = ?, relative_location = ?, latitude = ?, longitude = ?, contact_email = ?, contact_phone = ?,
      status = ?, enabled_modules_json = ?, manager_id = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.name ?? existing.name,
    d.category ?? existing.category,
    d.description ?? existing.description,
    d.location ?? existing.location,
    d.relativeLocation !== undefined ? d.relativeLocation : existing.relative_location || '',
    d.latitude !== undefined ? d.latitude : existing.latitude ?? null,
    d.longitude !== undefined ? d.longitude : existing.longitude ?? null,
    d.contactEmail ?? existing.contact_email,
    d.contactPhone ?? existing.contact_phone,
    d.status ?? existing.status,
    d.enabledModules ? JSON.stringify(d.enabledModules) : existing.enabled_modules_json,
    d.managerId !== undefined ? d.managerId : existing.manager_id,
    new Date().toISOString(),
    listingId
  );

  const updated = mapListingRow(db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId));
  recordActivityLog({
    scopeType: 'listing',
    scopeId: listingId,
    enterpriseId: existing.enterprise_id,
    brandId: existing.brand_id,
    listingId,
    actorName: req.auth!.user.fullName,
    activity: `Updated listing settings for ${updated.name}`,
    affectedResource: updated.name,
  });
  res.json({ listing: updated });
});

// ============================================================
// LINKING REQUESTS & RELATIONSHIP GOVERNANCE
// ============================================================

apiRouter.get('/linking-requests', requireAuth, (req, res) => {
  const auth = req.auth!;
  let rows: any[] = [];
  if (auth.isSuperAdmin) {
    rows = db
      .prepare(
        `SELECT lr.*, l.name as listing_name, l.independent_owner_name, l.category as business_category,
                l.contact_email, l.contact_phone, b.name as target_brand_name, e.display_name as target_enterprise_name,
                e.type as target_enterprise_type
         FROM linking_requests lr
         JOIN listings l ON l.id = lr.listing_id
         JOIN brands b ON b.id = lr.target_brand_id
         JOIN enterprises e ON e.id = lr.target_enterprise_id
         ORDER BY lr.created_at DESC`
      )
      .all();
  } else {
    const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
    const brandIds = auth.user.assignments.filter((a) => a.scopeType === 'brand' && a.brandId).map((a) => a.brandId!);
    const listIds = auth.user.assignments.filter((a) => a.scopeType === 'listing' && a.listingId).map((a) => a.listingId!);

    const clauses: string[] = [];
    const params: any[] = [];
    if (entIds.length) {
      clauses.push(`lr.target_enterprise_id IN (${entIds.map(() => '?').join(',')})`);
      params.push(...entIds);
    }
    if (brandIds.length) {
      clauses.push(`lr.target_brand_id IN (${brandIds.map(() => '?').join(',')})`);
      params.push(...brandIds);
    }
    if (listIds.length) {
      clauses.push(`lr.listing_id IN (${listIds.map(() => '?').join(',')})`);
      params.push(...listIds);
    }
    if (!clauses.length) {
      res.json({ items: [] });
      return;
    }
    rows = db
      .prepare(
        `SELECT lr.*, l.name as listing_name, l.independent_owner_name, l.category as business_category,
                l.contact_email, l.contact_phone, b.name as target_brand_name, e.display_name as target_enterprise_name,
                e.type as target_enterprise_type
         FROM linking_requests lr
         JOIN listings l ON l.id = lr.listing_id
         JOIN brands b ON b.id = lr.target_brand_id
         JOIN enterprises e ON e.id = lr.target_enterprise_id
         WHERE ${clauses.join(' OR ')}
         ORDER BY lr.created_at DESC`
      )
      .all(...params);
  }

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      listingId: r.listing_id,
      listingName: r.listing_name,
      independentOwnerName: r.independent_owner_name || 'Independent Entity',
      businessCategory: r.business_category,
      contactEmail: r.contact_email,
      contactPhone: r.contact_phone,
      targetBrandId: r.target_brand_id,
      targetBrandName: r.target_brand_name,
      targetEnterpriseId: r.target_enterprise_id,
      targetEnterpriseName: r.target_enterprise_name,
      targetEnterpriseType: r.target_enterprise_type || null,
      requestedRelationship: r.requested_relationship,
      requestedDataVisibility: JSON.parse(r.requested_data_visibility_json || '[]'),
      requestedPermissions: JSON.parse(r.requested_permissions_json || '[]'),
      status: r.status,
      decisionReason: r.decision_reason,
      decidedByName: r.decided_by_name,
      decidedAt: r.decided_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

apiRouter.post('/linking-requests', requireAuth, (req, res) => {
  const parsed = z
    .object({
      listingName: z.string().min(2).optional(),
      independentOwnerName: z.string().min(2).optional(),
      businessCategory: z.string().min(2).optional(),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().optional(),
      existingListingId: z.string().optional(),
      targetBrandId: z.string().min(1),
      requestedRelationship: z.string().min(2),
      requestedDataVisibility: z.array(z.string()).default(['Public Profile', 'Operating Hours']),
      requestedPermissions: z.array(z.string()).default(['brand.directory_display']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all linking request fields.' });
    return;
  }
  const d = parsed.data;
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(d.targetBrandId) as any;
  if (!brand) {
    res.status(404).json({ error: 'Target brand not found.' });
    return;
  }

  const now = new Date().toISOString();
  let listingId = d.existingListingId;

  if (!listingId) {
    if (!d.listingName || !d.independentOwnerName) {
      res.status(400).json({ error: 'Business name and independent legal owner name are required.' });
      return;
    }
    listingId = `list-${crypto.randomBytes(4).toString('hex')}`;
    db.prepare(
      `INSERT INTO listings (
        id, brand_id, enterprise_id, owner_type, independent_owner_name,
        name, category, description, location, contact_email, contact_phone,
        status, enabled_modules_json, created_at, updated_at
      ) VALUES (?, NULL, NULL, 'independent', ?, ?, ?, ?, 'Addis Ababa, Ethiopia', ?, ?, 'active', '["Operating Hours"]', ?, ?)`
    ).run(
      listingId,
      d.independentOwnerName,
      d.listingName,
      d.businessCategory || 'Hospitality & Dining',
      `Independent business owned by ${d.independentOwnerName}.`,
      d.contactEmail || 'partner@demo.enterprise.local',
      d.contactPhone || '+251 11 500 9000',
      now,
      now
    );
  }

  const reqId = `lreq-${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(
    `INSERT INTO linking_requests (
      id, listing_id, target_brand_id, target_enterprise_id,
      requested_relationship, requested_data_visibility_json, requested_permissions_json,
      status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(
    reqId,
    listingId,
    brand.id,
    brand.enterprise_id,
    d.requestedRelationship,
    JSON.stringify(d.requestedDataVisibility),
    JSON.stringify(d.requestedPermissions),
    now,
    now
  );

  recordActivityLog({
    scopeType: 'brand',
    scopeId: brand.id,
    enterpriseId: brand.enterprise_id,
    brandId: brand.id,
    listingId,
    actorName: req.auth!.user.fullName,
    activity: `Submitted linking request to ${brand.name}`,
    affectedResource: d.listingName || listingId,
    outcome: 'pending',
  });

  res.status(201).json({ id: reqId, status: 'pending' });
});

apiRouter.post('/linking-requests/:requestId/decision', requireAuth, requirePermission('linking_request.approve'), (req, res) => {
  const { requestId } = req.params;
  const parsed = z
    .object({
      decision: z.enum(['approve', 'decline']),
      reason: z.string().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Specify approve or decline.' });
    return;
  }
  if (parsed.data.decision === 'decline' && (!parsed.data.reason || parsed.data.reason.trim().length < 5)) {
    res.status(400).json({ error: 'Declining a linking request requires a clear reason (min 5 characters).' });
    return;
  }

  const lr = db.prepare('SELECT * FROM linking_requests WHERE id = ?').get(requestId) as any;
  if (!lr) {
    res.status(404).json({ error: 'Linking request not found.' });
    return;
  }
  if (lr.status !== 'pending') {
    res.status(409).json({ error: `Linking request is already ${lr.status}.` });
    return;
  }
  // Security rule: Listing managers cannot approve their own linking requests; only authorized target brand/enterprise/super admin can!
  if (!canAccessBrand(req.auth!, lr.target_brand_id)) {
    recordAuditLog({
      actorId: req.auth!.user.id,
      actorName: req.auth!.user.fullName,
      actorRole: req.auth!.user.primaryAssignment?.role || 'user',
      action: 'linking_request.approve',
      resource: 'LinkingRequest',
      resourceId: requestId,
      result: 'denied',
      ipAddress: getClientIp(req),
    });
    res.status(403).json({ error: 'Access denied. Only authorized administrators of the target brand can decide this request.' });
    return;
  }

  const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(lr.listing_id) as any;
  const brand = db.prepare('SELECT * FROM brands WHERE id = ?').get(lr.target_brand_id) as any;
  const now = new Date().toISOString();

  db.transaction(() => {
    const newStatus = parsed.data.decision === 'approve' ? 'approved' : 'declined';
    db.prepare(
      `UPDATE linking_requests SET status = ?, decision_reason = ?, decided_by_name = ?, decided_at = ?, updated_at = ? WHERE id = ?`
    ).run(
      newStatus,
      parsed.data.reason?.trim() || (newStatus === 'approved' ? 'Approved with preserved independent ownership.' : null),
      req.auth!.user.fullName,
      now,
      now,
      requestId
    );

    if (newStatus === 'approved') {
      // IMPORTANT: Linking NEVER transfers ownership; listing remains owner_type = 'independent'
      db.prepare(
        `INSERT INTO listing_relationships (
          id, listing_id, target_brand_id, target_enterprise_id,
          relationship_type, approved_permissions_json, status, approved_by_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`
      ).run(
        `rel-${crypto.randomBytes(4).toString('hex')}`,
        lr.listing_id,
        lr.target_brand_id,
        lr.target_enterprise_id,
        lr.requested_relationship,
        lr.requested_permissions_json,
        req.auth!.user.id,
        now,
        now
      );
    }
  })();

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: parsed.data.decision === 'approve' ? 'linking_request.approve' : 'linking_request.decline',
    resource: 'LinkingRequest',
    resourceId: requestId,
    enterpriseId: lr.target_enterprise_id,
    before: { status: 'pending' },
    after: {
      status: parsed.data.decision === 'approve' ? 'approved' : 'declined',
      ownershipTransferred: false,
      independentOwner: listing?.independent_owner_name,
    },
    ipAddress: getClientIp(req),
  });

  recordActivityLog({
    scopeType: 'brand',
    scopeId: lr.target_brand_id,
    enterpriseId: lr.target_enterprise_id,
    brandId: lr.target_brand_id,
    listingId: lr.listing_id,
    actorName: req.auth!.user.fullName,
    activity:
      parsed.data.decision === 'approve'
        ? `Approved business link for ${listing?.name} with ${brand?.name} (independent ownership preserved)`
        : `Declined business link request from ${listing?.name}`,
    affectedResource: listing?.name || lr.listing_id,
    outcome: parsed.data.decision === 'approve' ? 'completed' : 'declined',
  });

  if (listing?.contact_email) {
    queueEmailNotification(
      listing.contact_email,
      'linking_decision',
      `Your linking request with ${brand?.name} was ${parsed.data.decision === 'approve' ? 'approved' : 'declined'}`
    );
  }

  res.json({ success: true, status: parsed.data.decision === 'approve' ? 'approved' : 'declined' });
});

apiRouter.post('/relationships/:relationshipId/unlink', requireAuth, requirePermission('linking_request.unlink'), (req, res) => {
  const { relationshipId } = req.params;
  const parsed = z.object({ reason: z.string().min(5) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a reason for unlinking (min 5 characters).' });
    return;
  }
  const rel = db.prepare('SELECT * FROM listing_relationships WHERE id = ?').get(relationshipId) as any;
  if (!rel) {
    res.status(404).json({ error: 'Linked relationship not found.' });
    return;
  }
  if (!canAccessBrand(req.auth!, rel.target_brand_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE listing_relationships SET status = 'unlinked', updated_at = ? WHERE id = ?`).run(now, relationshipId);
    db.prepare(
      `UPDATE linking_requests SET status = 'unlinked', decision_reason = ?, updated_at = ?
       WHERE listing_id = ? AND target_brand_id = ? AND status = 'approved'`
    ).run(parsed.data.reason, now, rel.listing_id, rel.target_brand_id);
  })();

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'linking_request.unlink',
    resource: 'ListingRelationship',
    resourceId: relationshipId,
    enterpriseId: rel.target_enterprise_id,
    after: { status: 'unlinked', reason: parsed.data.reason },
    ipAddress: getClientIp(req),
  });

  res.json({ success: true });
});

// ============================================================
// BRANCHES & HEADQUARTERS GOVERNANCE (SINGLE ENTERPRISE)
// ============================================================

apiRouter.get('/enterprises/:enterpriseId/branches', requireAuth, (req, res) => {
  const { enterpriseId } = req.params;
  if (!canAccessEnterprise(req.auth!, enterpriseId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const ent = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  const sub = db.prepare('SELECT max_branches_entitlement FROM subscriptions WHERE enterprise_id = ?').get(enterpriseId) as any;
  const branches = (
    db
      .prepare(`SELECT * FROM branches WHERE enterprise_id = ? AND status != 'archived' ORDER BY is_headquarters DESC, name ASC`)
      .all(enterpriseId) as any[]
  ).map(mapBranchRow);

  res.json({
    items: branches,
    capacity: {
      used: branches.length,
      configuredMax: ent?.max_branches ?? 0,
      subscriptionMax: sub?.max_branches_entitlement ?? ent?.max_branches ?? 0,
      effectiveMax: Math.min(ent?.max_branches ?? 0, sub?.max_branches_entitlement ?? ent?.max_branches ?? 0),
    },
  });
});

apiRouter.post('/enterprises/:enterpriseId/branches', requireAuth, requirePermission('branch.create'), (req, res) => {
  const { enterpriseId } = req.params;
  if (!canAccessEnterprise(req.auth!, enterpriseId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const ent = db.prepare('SELECT * FROM enterprises WHERE id = ?').get(enterpriseId) as any;
  if (!ent) {
    res.status(404).json({ error: 'Enterprise not found.' });
    return;
  }
  if (ent.type !== 'single_enterprise') {
    res.status(400).json({ error: 'Branches belong only to Single Enterprise primary brands.' });
    return;
  }
  if (ent.status !== 'active') {
    res.status(403).json({ error: `Cannot add branches while enterprise status is ${ent.status}.` });
    return;
  }

  const brand = db.prepare(`SELECT * FROM brands WHERE enterprise_id = ? AND status != 'archived' LIMIT 1`).get(enterpriseId) as any;
  if (!brand) {
    res.status(400).json({ error: 'Enterprise primary brand not found.' });
    return;
  }

  const sub = db.prepare('SELECT max_branches_entitlement FROM subscriptions WHERE enterprise_id = ?').get(enterpriseId) as any;
  const activeCount = (
    db.prepare(`SELECT COUNT(*) as c FROM branches WHERE enterprise_id = ? AND status != 'archived'`).get(enterpriseId) as any
  ).c;
  const effectiveCap = Math.min(ent.max_branches, sub?.max_branches_entitlement ?? ent.max_branches);
  if (activeCount >= effectiveCap) {
    res.status(409).json({
      error: `Branch capacity reached (${activeCount}/${effectiveCap}). Upgrade your subscription or increase capacity to create another branch.`,
    });
    return;
  }

  const parsed = z
    .object({
      name: z.string().min(2),
      city: z.string().min(2),
      country: z.string().min(2).default('Ethiopia'),
      address: z.string().min(4),
      relativeLocation: z.string().optional().default(''),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      contactEmail: z.string().email(),
      contactPhone: z.string().min(4),
      managerId: z.string().nullable().optional(),
      isHeadquarters: z.boolean().default(false),
      allowBrandCreation: z.boolean().optional().default(false),
      roomCount: z.number().int().min(1).max(2000).default(80),
      enabledServices: z.array(z.string()).default(['Rooms & Suites', 'Dining']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required branch details including valid address and email.' });
    return;
  }

  const d = parsed.data;
  const duplicate = db
    .prepare(`SELECT id FROM branches WHERE brand_id = ? AND LOWER(name) = ? AND status != 'archived'`)
    .get(brand.id, d.name.trim().toLowerCase()) as any;
  if (duplicate) {
    res.status(409).json({ error: `A branch named "${d.name}" already exists under ${brand.name}.` });
    return;
  }

  const now = new Date().toISOString();
  const branchId = `br-${crypto.randomBytes(4).toString('hex')}`;

  db.transaction(() => {
    if (d.isHeadquarters) {
      db.prepare('UPDATE branches SET is_headquarters = 0, updated_at = ? WHERE brand_id = ? AND is_headquarters = 1').run(
        now,
        brand.id
      );
    }
    db.prepare(
      `INSERT INTO branches (
        id, brand_id, enterprise_id, name, city, country, address, relative_location, latitude, longitude,
        contact_email, contact_phone, is_headquarters, allow_brand_creation, manager_id, status,
        room_count, occupancy_rate, monthly_revenue, enabled_services_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 76, 210000, ?, ?, ?)`
    ).run(
      branchId,
      brand.id,
      enterpriseId,
      d.name.trim(),
      d.city.trim(),
      d.country.trim(),
      d.address.trim(),
      d.relativeLocation || '',
      d.latitude ?? null,
      d.longitude ?? null,
      d.contactEmail,
      d.contactPhone,
      d.isHeadquarters ? 1 : 0,
      d.allowBrandCreation ? 1 : 0,
      d.managerId ?? null,
      d.roomCount,
      JSON.stringify(d.enabledServices),
      now,
      now
    );
  })();

  const created = mapBranchRow(db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId));
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'branch.create',
    resource: 'Branch',
    resourceId: branchId,
    enterpriseId,
    enterpriseName: ent.display_name,
    after: { name: created.name, isHeadquarters: created.isHeadquarters },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'enterprise',
    scopeId: enterpriseId,
    enterpriseId,
    brandId: brand.id,
    actorName: req.auth!.user.fullName,
    activity: `Created branch ${created.name}${created.isHeadquarters ? ' (designated Headquarters)' : ''}`,
    affectedResource: created.name,
  });

  res.status(201).json({ branch: created });
});

apiRouter.patch('/branches/:branchId', requireAuth, requirePermission('branch.update'), (req, res) => {
  const { branchId } = req.params;
  if (!canAccessBranch(req.auth!, branchId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Branch not found.' });
    return;
  }

  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      city: z.string().min(2).optional(),
      country: z.string().min(2).optional(),
      address: z.string().min(4).optional(),
      relativeLocation: z.string().optional(),
      latitude: z.number().nullable().optional(),
      longitude: z.number().nullable().optional(),
      contactEmail: z.string().email().optional(),
      contactPhone: z.string().min(4).optional(),
      managerId: z.string().nullable().optional(),
      status: z.enum(['active', 'inactive', 'suspended', 'archived']).optional(),
      allowBrandCreation: z.boolean().optional(),
      roomCount: z.number().int().min(1).optional(),
      enabledServices: z.array(z.string()).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid branch update payload.' });
    return;
  }
  const d = parsed.data;
  // Only Head Office Admin or Super Admin can change whether a branch may add brands inside its facility
  const canToggleFacilityBrands =
    req.auth!.isSuperAdmin ||
    req.auth!.user.assignments.some(
      (a) =>
        a.role === 'enterprise_head_office_admin' &&
        a.status === 'active' &&
        a.enterpriseId === existing.enterprise_id
    );
  if (d.allowBrandCreation !== undefined && !canToggleFacilityBrands) {
    res.status(403).json({ error: 'Only Headquarters or Super Admin can change branch facility brand permissions.' });
    return;
  }
  if (existing.is_headquarters && d.status && d.status !== 'active') {
    res.status(409).json({
      error: 'Cannot suspend or archive the active Headquarters branch. Transfer Headquarters designation to another active branch first.',
    });
    return;
  }

  db.prepare(
    `UPDATE branches SET
      name = ?, city = ?, country = ?, address = ?, relative_location = ?, latitude = ?, longitude = ?, contact_email = ?, contact_phone = ?,
      manager_id = ?, allow_brand_creation = ?, status = ?, room_count = ?, enabled_services_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.name ?? existing.name,
    d.city ?? existing.city,
    d.country ?? existing.country,
    d.address ?? existing.address,
    d.relativeLocation !== undefined ? d.relativeLocation : existing.relative_location || '',
    d.latitude !== undefined ? d.latitude : existing.latitude ?? null,
    d.longitude !== undefined ? d.longitude : existing.longitude ?? null,
    d.contactEmail ?? existing.contact_email,
    d.contactPhone ?? existing.contact_phone,
    d.managerId !== undefined ? d.managerId : existing.manager_id,
    d.allowBrandCreation !== undefined ? (d.allowBrandCreation ? 1 : 0) : existing.allow_brand_creation ?? 0,
    d.status ?? existing.status,
    d.roomCount ?? existing.room_count,
    d.enabledServices ? JSON.stringify(d.enabledServices) : existing.enabled_services_json,
    new Date().toISOString(),
    branchId
  );

  const updated = mapBranchRow(db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId));
  recordActivityLog({
    scopeType: 'enterprise',
    scopeId: existing.enterprise_id,
    enterpriseId: existing.enterprise_id,
    brandId: existing.brand_id,
    actorName: req.auth!.user.fullName,
    activity: `Updated branch ${updated.name}`,
    affectedResource: updated.name,
  });
  res.json({ branch: updated });
});

apiRouter.post('/branches/:branchId/set-headquarters', requireAuth, requirePermission('branch.set_headquarters'), (req, res) => {
  const { branchId } = req.params;
  if (!canAccessBranch(req.auth!, branchId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const target = db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId) as any;
  if (!target) {
    res.status(404).json({ error: 'Branch not found.' });
    return;
  }
  if (target.status !== 'active') {
    res.status(409).json({ error: 'Only an active branch can be designated as Headquarters.' });
    return;
  }
  if (target.is_headquarters) {
    res.status(400).json({ error: `${target.name} is already the designated Headquarters.` });
    return;
  }

  const prevHq = db
    .prepare('SELECT id, name FROM branches WHERE brand_id = ? AND is_headquarters = 1')
    .get(target.brand_id) as any;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare('UPDATE branches SET is_headquarters = 0, updated_at = ? WHERE brand_id = ?').run(now, target.brand_id);
    db.prepare('UPDATE branches SET is_headquarters = 1, updated_at = ? WHERE id = ?').run(now, branchId);
  })();

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'branch.set_headquarters',
    resource: 'Branch',
    resourceId: branchId,
    enterpriseId: target.enterprise_id,
    before: { headquarters: prevHq?.name || null },
    after: { headquarters: target.name },
    ipAddress: getClientIp(req),
  });
  recordActivityLog({
    scopeType: 'enterprise',
    scopeId: target.enterprise_id,
    enterpriseId: target.enterprise_id,
    brandId: target.brand_id,
    actorName: req.auth!.user.fullName,
    activity: `Transferred Headquarters designation from ${prevHq?.name || 'None'} to ${target.name}`,
    affectedResource: target.name,
  });

  res.json({
    branch: mapBranchRow(db.prepare('SELECT * FROM branches WHERE id = ?').get(branchId)),
    previousHeadquarters: prevHq?.name || null,
  });
});

// ============================================================
// ADMINISTRATORS, SCOPED INVITATIONS & TEMPORARY CREDENTIALS
// ============================================================

apiRouter.get('/administrators', requireAuth, requirePermission('user.view'), (req, res) => {
  const auth = req.auth!;
  let userIds: string[] = [];

  if (auth.isSuperAdmin) {
    userIds = (db.prepare('SELECT id FROM users ORDER BY created_at DESC').all() as any[]).map((r) => r.id);
  } else {
    const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
    const brandIds = auth.user.assignments.filter((a) => a.scopeType === 'brand' && a.brandId).map((a) => a.brandId!);

    const clauses: string[] = [];
    const params: any[] = [];
    if (entIds.length) {
      clauses.push(`enterprise_id IN (${entIds.map(() => '?').join(',')})`);
      params.push(...entIds);
    }
    if (brandIds.length) {
      clauses.push(`brand_id IN (${brandIds.map(() => '?').join(',')})`);
      params.push(...brandIds);
    }
    if (!clauses.length) {
      res.status(403).json({ error: 'No user administration scope assigned.' });
      return;
    }
    userIds = (
      db
        .prepare(`SELECT DISTINCT user_id FROM role_assignments WHERE status = 'active' AND (${clauses.join(' OR ')})`)
        .all(...params) as any[]
    ).map((r) => r.user_id);
  }

  const users = userIds.map((id) => loadUserProfile(id)).filter(Boolean);
  res.json({ items: users });
});

apiRouter.post('/administrators/invite', requireAuth, requirePermission('user.invite'), (req, res) => {
  const parsed = z
    .object({
      fullName: z.string().min(2),
      email: z.string().email(),
      phone: z.string().optional().default(''),
      jobTitle: z.string().optional().default(''),
      role: z.enum([
        'super_admin',
        'enterprise_head_office_admin',
        'brand_admin',
        'listing_manager',
        'branch_manager',
      ]),
      scopeType: z.enum(['platform', 'enterprise', 'brand', 'listing', 'branch']),
      scopeId: z.string().nullable().optional(),
      permissions: z.array(z.string()).optional(),
      expiryHours: z.number().int().min(4).max(168).default(48),
      temporaryPassword: z.string().min(8).optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required administrator invitation fields.', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const auth = req.auth!;

  // Strict server-side authorization & role-to-scope parity enforcement
  const expectedScopeByRole: Record<RoleType, ScopeType> = {
    super_admin: 'platform',
    enterprise_head_office_admin: 'enterprise',
    brand_admin: 'brand',
    listing_manager: 'listing',
    branch_manager: 'branch',
  };

  if (d.role === 'super_admin' || d.scopeType === 'platform') {
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only an existing Super Admin can invite another Super Admin.' });
      return;
    }
    if (d.role !== 'super_admin' || d.scopeType !== 'platform') {
      res.status(400).json({ error: 'Super Admin accounts must be assigned to platform-wide scope.' });
      return;
    }
  } else if (expectedScopeByRole[d.role] !== d.scopeType) {
    res.status(400).json({ error: 'The selected scope does not match the chosen administrator role.' });
    return;
  }

  // Resolve and verify scope entity and caller authorization
  let enterpriseId: string | null = null;
  let brandId: string | null = null;
  let listingId: string | null = null;
  let branchId: string | null = null;
  let resolvedScopeId: string | null = null;
  let scopeName = '';

  if (d.scopeType === 'platform') {
    resolvedScopeId = null;
    scopeName = 'Meridian Platform';
  } else {
    if (!d.scopeId || !d.scopeId.trim()) {
      res.status(400).json({ error: 'Please select a target workspace or entity for this administrator.' });
      return;
    }
    resolvedScopeId = d.scopeId.trim();

    if (d.scopeType === 'enterprise') {
      if (!auth.isSuperAdmin && !canAccessEnterprise(auth, resolvedScopeId)) {
        res.status(403).json({ error: 'Cannot invite administrators outside your enterprise scope.' });
        return;
      }
      const ent = db.prepare('SELECT id, head_office_name FROM enterprises WHERE id = ?').get(resolvedScopeId) as any;
      if (!ent) {
        res.status(404).json({ error: 'Selected enterprise scope not found.' });
        return;
      }
      enterpriseId = ent.id;
      scopeName = ent.head_office_name;
    } else if (d.scopeType === 'brand') {
      if (!canAccessBrand(auth, resolvedScopeId)) {
        res.status(403).json({ error: 'Cannot invite administrators for a brand outside your scope.' });
        return;
      }
      const brand = db.prepare('SELECT id, name, enterprise_id FROM brands WHERE id = ?').get(resolvedScopeId) as any;
      if (!brand) {
        res.status(404).json({ error: 'Selected brand scope not found.' });
        return;
      }
      enterpriseId = brand.enterprise_id;
      brandId = brand.id;
      scopeName = brand.name;
    } else if (d.scopeType === 'listing') {
      if (!canMutateListing(auth, resolvedScopeId)) {
        res.status(403).json({ error: 'Cannot assign listing managers outside your owned scope.' });
        return;
      }
      const listing = db.prepare('SELECT id, name, brand_id, enterprise_id FROM listings WHERE id = ?').get(resolvedScopeId) as any;
      if (!listing) {
        res.status(404).json({ error: 'Selected listing not found.' });
        return;
      }
      enterpriseId = listing.enterprise_id;
      brandId = listing.brand_id;
      listingId = listing.id;
      scopeName = listing.name;
    } else if (d.scopeType === 'branch') {
      if (!canAccessBranch(auth, resolvedScopeId)) {
        res.status(403).json({ error: 'Cannot assign branch managers outside your scope.' });
        return;
      }
      const br = db.prepare('SELECT id, name, brand_id, enterprise_id FROM branches WHERE id = ?').get(resolvedScopeId) as any;
      if (!br) {
        res.status(404).json({ error: 'Selected branch not found.' });
        return;
      }
      enterpriseId = br.enterprise_id;
      brandId = br.brand_id;
      branchId = br.id;
      scopeName = br.name;
    }
  }

  // Enforce permission policy: Super Admins receive full platform capabilities; scoped callers cannot escalate privileges
  const defaultPerms = ROLE_DEFAULT_PERMISSIONS[d.role as RoleType];
  const requestedPerms =
    d.role === 'super_admin'
      ? ROLE_DEFAULT_PERMISSIONS.super_admin
      : ((d.permissions?.length ? d.permissions : defaultPerms) as PermissionCode[]);
  const grantedPerms = auth.isSuperAdmin
    ? requestedPerms
    : requestedPerms.filter((p) => auth.user.effectivePermissions.includes(p));

  const email = d.email.toLowerCase().trim();
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as any;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + d.expiryHours * 3600 * 1000).toISOString();
  const tempPassword = d.temporaryPassword?.trim() || generateTemporaryPassword();

  let userId = existingUser?.id;
  let isNewAccount = false;

  db.transaction(() => {
    if (!userId) {
      isNewAccount = true;
      userId = `usr-${crypto.randomBytes(5).toString('hex')}`;
      db.prepare(
        `INSERT INTO users (
          id, email, full_name, phone, job_title, account_status, invitation_status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'pending_activation', 'pending', ?)`
      ).run(
        userId,
        email,
        d.fullName.trim(),
        d.phone,
        d.jobTitle || (d.role === 'super_admin' ? 'Platform Super Administrator' : `${scopeName} Administrator`),
        now
      );

      db.prepare('INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, 0, 0, ?)').run(
        userId,
        now
      );
      db.prepare(
        `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, userId, hashSecret(tempPassword), expiresAt, auth.user.id, now);
    }

    db.prepare(
      `INSERT INTO role_assignments (
        id, user_id, role, scope_type, scope_id, scope_name,
        enterprise_id, brand_id, listing_id, branch_id, permissions_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(
      `asg-${crypto.randomBytes(4).toString('hex')}`,
      userId,
      d.role,
      d.scopeType,
      resolvedScopeId,
      scopeName,
      enterpriseId,
      brandId,
      listingId,
      branchId,
      JSON.stringify(grantedPerms),
      now
    );
  })();

  recordAuditLog({
    actorId: auth.user.id,
    actorName: auth.user.fullName,
    actorRole: auth.user.primaryAssignment?.role || 'admin',
    action: 'user.invite',
    resource: 'Administrator',
    resourceId: userId,
    enterpriseId,
    after: { email, role: d.role, scopeName, expiresAt },
    ipAddress: getClientIp(req),
  });
  if (enterpriseId || brandId) {
    recordActivityLog({
      scopeType: brandId ? 'brand' : 'enterprise',
      scopeId: brandId || enterpriseId!,
      enterpriseId,
      brandId,
      actorName: auth.user.fullName,
      activity: `Invited ${d.fullName} as ${d.role.replace(/_/g, ' ')} for ${scopeName}`,
      affectedResource: d.fullName,
      outcome: 'pending',
    });
  }
  queueEmailNotification(
    email,
    'administrator_invitation',
    `Activation instructions for ${scopeName} on Meridian Enterprise`
  );

  res.status(201).json({
    administrator: loadUserProfile(userId),
    temporaryCredential: isNewAccount ? tempPassword : null,
    expiresAt,
    message: isNewAccount
      ? 'Invitation sent. Share the one-time temporary credential securely — it will not be shown again.'
      : 'Additional scoped assignment added to existing administrator account.',
  });
});

apiRouter.post('/administrators/:userId/regenerate-credential', requireAuth, requirePermission('user.invite'), (req, res) => {
  const { userId } = req.params;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!user) {
    res.status(404).json({ error: 'Administrator not found.' });
    return;
  }
  if (user.account_status !== 'pending_activation') {
    res.status(409).json({ error: 'Account is already activated. Use password reset instead.' });
    return;
  }
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const tempPassword = generateTemporaryPassword();

  db.transaction(() => {
    db.prepare('UPDATE temporary_credentials SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
    db.prepare(
      `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`tcred-${crypto.randomBytes(4).toString('hex')}`, userId, hashSecret(tempPassword), expiresAt, req.auth!.user.id, now);
    db.prepare(`UPDATE users SET invitation_status = 'pending' WHERE id = ?`).run(userId);
  })();

  queueEmailNotification(user.email, 'invitation_resent', 'Updated Meridian Enterprise onboarding instructions');
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'user.regenerate_temp_credential',
    resource: 'Administrator',
    resourceId: userId,
    ipAddress: getClientIp(req),
  });

  res.json({ temporaryCredential: tempPassword, expiresAt });
});

apiRouter.post('/administrators/:userId/suspend', requireAuth, requirePermission('user.suspend'), (req, res) => {
  const { userId } = req.params;
  if (userId === req.auth!.user.id) {
    res.status(400).json({ error: 'You cannot suspend your own account.' });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  if (!user) {
    res.status(404).json({ error: 'Administrator not found.' });
    return;
  }
  const nextStatus = user.account_status === 'suspended' ? 'active' : 'suspended';
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(nextStatus, userId);
    if (nextStatus === 'suspended') {
      db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
    }
  })();

  queueEmailNotification(
    user.email,
    nextStatus === 'suspended' ? 'account_suspended' : 'account_restored',
    `Your Meridian Enterprise account status is now ${nextStatus}`
  );
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: nextStatus === 'suspended' ? 'user.suspend' : 'user.restore',
    resource: 'Administrator',
    resourceId: userId,
    after: { accountStatus: nextStatus },
    ipAddress: getClientIp(req),
  });

  res.json({ administrator: loadUserProfile(userId) });
});

apiRouter.post('/role-assignments/:assignmentId/revoke', requireAuth, requirePermission('user.revoke'), (req, res) => {
  const { assignmentId } = req.params;
  const asg = db.prepare('SELECT * FROM role_assignments WHERE id = ?').get(assignmentId) as any;
  if (!asg) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  if (!req.auth!.isSuperAdmin) {
    const allowed =
      (asg.enterprise_id && canAccessEnterprise(req.auth!, asg.enterprise_id)) ||
      (asg.brand_id && canAccessBrand(req.auth!, asg.brand_id));
    if (!allowed) {
      res.status(403).json({ error: 'Cannot revoke assignments outside your scope.' });
      return;
    }
  }

  db.prepare(`UPDATE role_assignments SET status = 'revoked' WHERE id = ?`).run(assignmentId);
  const user = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(asg.user_id) as any;
  if (user) {
    queueEmailNotification(user.email, 'assignment_revoked', `Your assignment for ${asg.scope_name} has been revoked`);
  }
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'user.revoke_assignment',
    resource: 'RoleAssignment',
    resourceId: assignmentId,
    enterpriseId: asg.enterprise_id,
    after: { revokedScope: asg.scope_name, accountRemainsIntact: true },
    ipAddress: getClientIp(req),
  });

  res.json({ success: true });
});

// ============================================================
// STAGIONI RESTAURANT OPERATIONS (MENUS, ITEMS, RESERVATIONS, HOURS)
// ============================================================

apiRouter.post('/listings/:listingId/menus', requireAuth, requirePermission('menu.create'), (req, res) => {
  const { listingId } = req.params;
  if (!canMutateListing(req.auth!, listingId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().min(2),
      description: z.string().optional().default(''),
      menuType: z.enum(['main', 'lunch', 'seasonal', 'drinks', 'tasting']).default('seasonal'),
      availabilitySchedule: z.string().default('Daily · 12:00 – 22:30'),
      startDate: z.string().nullable().optional(),
      endDate: z.string().nullable().optional(),
      defaultCategoryName: z.string().optional().default('Featured Selections'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Menu name is required.' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const menuId = `menu-${crypto.randomBytes(4).toString('hex')}`;
  const catId = `mcat-${crypto.randomBytes(4).toString('hex')}`;

  db.transaction(() => {
    db.prepare(
      `INSERT INTO menus (id, listing_id, name, description, menu_type, availability_schedule, start_date, end_date, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
    ).run(menuId, listingId, d.name, d.description, d.menuType, d.availabilitySchedule, d.startDate || null, d.endDate || null, now, now);
    db.prepare('INSERT INTO menu_categories (id, menu_id, name, sort_order) VALUES (?, ?, ?, 1)').run(
      catId,
      menuId,
      d.defaultCategoryName
    );
  })();

  recordActivityLog({
    scopeType: 'listing',
    scopeId: listingId,
    listingId,
    actorName: req.auth!.user.fullName,
    activity: `Created menu "${d.name}"`,
    affectedResource: d.name,
  });
  res.status(201).json({ id: menuId, categoryId: catId });
});

apiRouter.patch('/menus/:menuId', requireAuth, requirePermission('menu.update'), (req, res) => {
  const { menuId } = req.params;
  const existing = db.prepare('SELECT * FROM menus WHERE id = ?').get(menuId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Menu not found.' });
    return;
  }
  if (!canMutateListing(req.auth!, existing.listing_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      description: z.string().optional(),
      availabilitySchedule: z.string().optional(),
      status: z.enum(['published', 'draft', 'archived']).optional(),
      newCategoryName: z.string().min(2).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid menu update.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE menus SET name = ?, description = ?, availability_schedule = ?, status = ?, updated_at = ? WHERE id = ?`
  ).run(
    d.name ?? existing.name,
    d.description ?? existing.description,
    d.availabilitySchedule ?? existing.availability_schedule,
    d.status ?? existing.status,
    new Date().toISOString(),
    menuId
  );
  if (d.newCategoryName) {
    const cnt = (db.prepare('SELECT COUNT(*) as c FROM menu_categories WHERE menu_id = ?').get(menuId) as any).c;
    db.prepare('INSERT INTO menu_categories (id, menu_id, name, sort_order) VALUES (?, ?, ?, ?)').run(
      `mcat-${crypto.randomBytes(4).toString('hex')}`,
      menuId,
      d.newCategoryName,
      cnt + 1
    );
  }
  recordActivityLog({
    scopeType: 'listing',
    scopeId: existing.listing_id,
    listingId: existing.listing_id,
    actorName: req.auth!.user.fullName,
    activity: d.status ? `Changed menu "${existing.name}" status to ${d.status}` : `Updated menu "${existing.name}"`,
    affectedResource: d.name ?? existing.name,
  });
  res.json({ success: true });
});

apiRouter.post('/menus/:menuId/duplicate', requireAuth, requirePermission('menu.create'), (req, res) => {
  const { menuId } = req.params;
  const orig = db.prepare('SELECT * FROM menus WHERE id = ?').get(menuId) as any;
  if (!orig || !canMutateListing(req.auth!, orig.listing_id)) {
    res.status(403).json({ error: 'Access denied or menu not found.' });
    return;
  }
  const now = new Date().toISOString();
  const newMenuId = `menu-${crypto.randomBytes(4).toString('hex')}`;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO menus (id, listing_id, name, description, menu_type, availability_schedule, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
    ).run(newMenuId, orig.listing_id, `${orig.name} (Copy)`, orig.description, orig.menu_type, orig.availability_schedule, now, now);

    const cats = db.prepare('SELECT * FROM menu_categories WHERE menu_id = ?').all(menuId) as any[];
    for (const c of cats) {
      const newCatId = `mcat-${crypto.randomBytes(4).toString('hex')}`;
      db.prepare('INSERT INTO menu_categories (id, menu_id, name, sort_order) VALUES (?, ?, ?, ?)').run(
        newCatId,
        newMenuId,
        c.name,
        c.sort_order
      );
      const items = db.prepare('SELECT * FROM menu_items WHERE category_id = ?').all(c.id) as any[];
      for (const it of items) {
        db.prepare(
          `INSERT INTO menu_items (id, menu_id, category_id, name, description, price, currency, image_url, available, dietary_tags_json, prep_notes, sort_order, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `mitem-${crypto.randomBytes(4).toString('hex')}`,
          newMenuId,
          newCatId,
          it.name,
          it.description,
          it.price,
          it.currency,
          it.image_url,
          it.available,
          it.dietary_tags_json,
          it.prep_notes,
          it.sort_order,
          now
        );
      }
    }
  })();
  res.status(201).json({ id: newMenuId });
});

apiRouter.delete('/menus/:menuId', requireAuth, requirePermission('menu.delete'), (req, res) => {
  const { menuId } = req.params;
  const orig = db.prepare('SELECT * FROM menus WHERE id = ?').get(menuId) as any;
  if (!orig) {
    res.status(404).json({ error: 'Menu not found.' });
    return;
  }
  if (!canMutateListing(req.auth!, orig.listing_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare('DELETE FROM menus WHERE id = ?').run(menuId);
  recordActivityLog({
    scopeType: 'listing',
    scopeId: orig.listing_id,
    listingId: orig.listing_id,
    actorName: req.auth!.user.fullName,
    activity: `Deleted menu "${orig.name}"`,
    affectedResource: orig.name,
  });
  res.json({ success: true });
});

apiRouter.post('/menus/:menuId/items', requireAuth, requirePermission('menu.create'), (req, res) => {
  const { menuId } = req.params;
  const menu = db.prepare('SELECT * FROM menus WHERE id = ?').get(menuId) as any;
  if (!menu || !canMutateListing(req.auth!, menu.listing_id)) {
    res.status(403).json({ error: 'Access denied or menu not found.' });
    return;
  }
  const parsed = z
    .object({
      categoryId: z.string().min(1),
      name: z.string().min(2),
      description: z.string().optional().default(''),
      price: z.number().positive(),
      currency: z.string().default('ETB'),
      available: z.boolean().default(true),
      dietaryTags: z.array(z.string()).default([]),
      prepNotes: z.string().optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Item name, category, and positive price are required.' });
    return;
  }
  const d = parsed.data;
  const maxOrder = ((db.prepare('SELECT MAX(sort_order) as m FROM menu_items WHERE menu_id = ?').get(menuId) as any)?.m || 0) + 1;
  const itemId = `mitem-${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(
    `INSERT INTO menu_items (id, menu_id, category_id, name, description, price, currency, available, dietary_tags_json, prep_notes, sort_order, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    itemId,
    menuId,
    d.categoryId,
    d.name,
    d.description,
    d.price,
    d.currency,
    d.available ? 1 : 0,
    JSON.stringify(d.dietaryTags),
    d.prepNotes,
    maxOrder,
    new Date().toISOString()
  );
  recordActivityLog({
    scopeType: 'listing',
    scopeId: menu.listing_id,
    listingId: menu.listing_id,
    actorName: req.auth!.user.fullName,
    activity: `Added menu item "${d.name}" (${d.price} ${d.currency})`,
    affectedResource: menu.name,
  });
  res.status(201).json({ id: itemId });
});

apiRouter.patch('/menu-items/:itemId', requireAuth, requirePermission('menu.update'), (req, res) => {
  const { itemId } = req.params;
  const item = db
    .prepare('SELECT mi.*, m.listing_id FROM menu_items mi JOIN menus m ON m.id = mi.menu_id WHERE mi.id = ?')
    .get(itemId) as any;
  if (!item || !canMutateListing(req.auth!, item.listing_id)) {
    res.status(403).json({ error: 'Access denied or item not found.' });
    return;
  }
  const parsed = z
    .object({
      name: z.string().min(2).optional(),
      description: z.string().optional(),
      price: z.number().positive().optional(),
      available: z.boolean().optional(),
      dietaryTags: z.array(z.string()).optional(),
      prepNotes: z.string().optional(),
      sortOrder: z.number().int().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid menu item update.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE menu_items SET name = ?, description = ?, price = ?, available = ?, dietary_tags_json = ?, prep_notes = ?, sort_order = ?, updated_at = ? WHERE id = ?`
  ).run(
    d.name ?? item.name,
    d.description ?? item.description,
    d.price ?? item.price,
    d.available !== undefined ? (d.available ? 1 : 0) : item.available,
    d.dietaryTags ? JSON.stringify(d.dietaryTags) : item.dietary_tags_json,
    d.prepNotes ?? item.prep_notes,
    d.sortOrder ?? item.sort_order,
    new Date().toISOString(),
    itemId
  );
  recordActivityLog({
    scopeType: 'listing',
    scopeId: item.listing_id,
    listingId: item.listing_id,
    actorName: req.auth!.user.fullName,
    activity:
      d.available !== undefined
        ? `Marked "${item.name}" as ${d.available ? 'available' : 'unavailable'}`
        : `Updated menu item "${d.name ?? item.name}"`,
    affectedResource: d.name ?? item.name,
  });
  res.json({ success: true });
});

apiRouter.delete('/menu-items/:itemId', requireAuth, requirePermission('menu.delete'), (req, res) => {
  const { itemId } = req.params;
  const item = db
    .prepare('SELECT mi.*, m.listing_id FROM menu_items mi JOIN menus m ON m.id = mi.menu_id WHERE mi.id = ?')
    .get(itemId) as any;
  if (!item || !canMutateListing(req.auth!, item.listing_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(itemId);
  recordActivityLog({
    scopeType: 'listing',
    scopeId: item.listing_id,
    listingId: item.listing_id,
    actorName: req.auth!.user.fullName,
    activity: `Deleted menu item "${item.name}"`,
    affectedResource: item.name,
  });
  res.json({ success: true });
});

apiRouter.post('/listings/:listingId/reservations', requireAuth, requirePermission('booking.manage'), (req, res) => {
  const { listingId } = req.params;
  if (!canMutateListing(req.auth!, listingId)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const parsed = z
    .object({
      guestName: z.string().min(2),
      guestEmail: z.string().email(),
      guestPhone: z.string().min(4),
      partySize: z.number().int().min(1).max(30),
      reservationDate: z.string().min(8),
      reservationTime: z.string().min(4),
      tableNumber: z.string().min(1),
      specialRequests: z.string().optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete all guest reservation details.' });
    return;
  }
  const d = parsed.data;
  const now = new Date().toISOString();
  const resId = `res-${crypto.randomBytes(4).toString('hex')}`;
  db.prepare(
    `INSERT INTO reservations (id, listing_id, guest_name, guest_email, guest_phone, party_size, reservation_date, reservation_time, table_number, status, special_requests, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
  ).run(
    resId,
    listingId,
    d.guestName,
    d.guestEmail,
    d.guestPhone,
    d.partySize,
    d.reservationDate,
    d.reservationTime,
    d.tableNumber,
    d.specialRequests,
    now,
    now
  );
  recordActivityLog({
    scopeType: 'listing',
    scopeId: listingId,
    listingId,
    actorName: req.auth!.user.fullName,
    activity: `Booked table ${d.tableNumber} for ${d.guestName} (party of ${d.partySize})`,
    affectedResource: `Reservation ${resId}`,
  });
  res.status(201).json({ id: resId });
});

apiRouter.patch('/reservations/:reservationId', requireAuth, requirePermission('booking.manage'), (req, res) => {
  const { reservationId } = req.params;
  const existing = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationId) as any;
  if (!existing || !canMutateListing(req.auth!, existing.listing_id)) {
    res.status(403).json({ error: 'Access denied or reservation not found.' });
    return;
  }
  const parsed = z
    .object({
      status: z.enum(['pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show']).optional(),
      tableNumber: z.string().min(1).optional(),
      partySize: z.number().int().min(1).max(30).optional(),
      specialRequests: z.string().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reservation update.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE reservations SET status = ?, table_number = ?, party_size = ?, special_requests = ?, updated_at = ? WHERE id = ?`
  ).run(
    d.status ?? existing.status,
    d.tableNumber ?? existing.table_number,
    d.partySize ?? existing.party_size,
    d.specialRequests ?? existing.special_requests,
    new Date().toISOString(),
    reservationId
  );
  recordActivityLog({
    scopeType: 'listing',
    scopeId: existing.listing_id,
    listingId: existing.listing_id,
    actorName: req.auth!.user.fullName,
    activity: `Updated reservation for ${existing.guest_name} (${d.status ?? existing.status}, Table ${d.tableNumber ?? existing.table_number})`,
    affectedResource: existing.guest_name,
  });
  res.json({ success: true });
});

apiRouter.patch('/operating-hours/:hourId', requireAuth, requirePermission('listing.update'), (req, res) => {
  const { hourId } = req.params;
  const existing = db.prepare('SELECT * FROM operating_hours WHERE id = ?').get(hourId) as any;
  if (!existing || !canMutateListing(req.auth!, existing.listing_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const parsed = z
    .object({
      isOpen: z.boolean().optional(),
      openTime: z.string().optional(),
      closeTime: z.string().optional(),
      serviceNotes: z.string().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid operating hours payload.' });
    return;
  }
  const d = parsed.data;
  db.prepare('UPDATE operating_hours SET is_open = ?, open_time = ?, close_time = ?, service_notes = ? WHERE id = ?').run(
    d.isOpen !== undefined ? (d.isOpen ? 1 : 0) : existing.is_open,
    d.openTime ?? existing.open_time,
    d.closeTime ?? existing.close_time,
    d.serviceNotes ?? existing.service_notes,
    hourId
  );
  recordActivityLog({
    scopeType: 'listing',
    scopeId: existing.listing_id,
    listingId: existing.listing_id,
    actorName: req.auth!.user.fullName,
    activity: `Updated ${existing.day_of_week} operating hours`,
    affectedResource: existing.day_of_week,
  });
  res.json({ success: true });
});

/** Bulk update weekly operating hours for a listing when the caller's role has mutation access. */
apiRouter.put('/listings/:listingId/operating-hours', requireAuth, requirePermission('listing.update'), (req, res) => {
  const { listingId } = req.params;
  if (!canMutateListing(req.auth!, listingId)) {
    res.status(403).json({ error: 'Access denied. Only an authorized venue manager or parent owner can update hours.' });
    return;
  }
  const parsed = z
    .object({
      hours: z
        .array(
          z.object({
            id: z.string().optional(),
            dayOfWeek: z.string().min(2),
            isOpen: z.boolean(),
            openTime: z.string().min(1),
            closeTime: z.string().min(1),
            serviceNotes: z.string().optional().default(''),
          })
        )
        .min(1),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weekly operating hours schedule.' });
    return;
  }

  db.transaction(() => {
    const updateStmt = db.prepare(
      'UPDATE operating_hours SET is_open = ?, open_time = ?, close_time = ?, service_notes = ? WHERE id = ? AND listing_id = ?'
    );
    const insertStmt = db.prepare(
      `INSERT INTO operating_hours (id, listing_id, day_of_week, is_open, open_time, close_time, service_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const h of parsed.data.hours) {
      if (h.id) {
        updateStmt.run(h.isOpen ? 1 : 0, h.openTime, h.closeTime, h.serviceNotes || '', h.id, listingId);
      } else {
        insertStmt.run(
          `hr-${listingId}-${crypto.randomBytes(3).toString('hex')}`,
          listingId,
          h.dayOfWeek,
          h.isOpen ? 1 : 0,
          h.openTime,
          h.closeTime,
          h.serviceNotes || ''
        );
      }
    }
  })();

  recordActivityLog({
    scopeType: 'listing',
    scopeId: listingId,
    listingId,
    actorName: req.auth!.user.fullName,
    activity: 'Updated weekly operating hours schedule',
    affectedResource: 'Operating Hours',
  });

  const updated = db
    .prepare(`SELECT * FROM operating_hours WHERE listing_id = ?`)
    .all(listingId)
    .map((h: any) => ({
      id: h.id,
      listingId: h.listing_id,
      dayOfWeek: h.day_of_week,
      isOpen: Boolean(h.is_open),
      openTime: h.open_time,
      closeTime: h.close_time,
      serviceNotes: h.service_notes,
    }));

  res.json({ operatingHours: updated });
});

// ============================================================
// SUBSCRIPTIONS & BILLING
// ============================================================

apiRouter.get('/subscriptions', requireAuth, requirePermission('subscription.view'), (req, res) => {
  const auth = req.auth!;
  const plans = db.prepare('SELECT * FROM subscription_plans ORDER BY monthly_price_usd ASC').all().map((p: any) => ({
    id: p.id,
    name: p.name,
    audience: p.audience,
    monthlyPriceUsd: p.monthly_price_usd,
    annualPriceUsd: p.annual_price_usd,
    maxBrands: p.max_brands,
    maxBranches: p.max_branches,
    includedModules: JSON.parse(p.included_modules_json || '[]'),
    activeSubscriptions: (db.prepare('SELECT COUNT(*) as c FROM subscriptions WHERE plan_id = ?').get(p.id) as any).c,
  }));

  let rows: any[] = [];
  if (auth.isSuperAdmin) {
    rows = db
      .prepare(
        `SELECT s.*, e.display_name, e.type as enterprise_type, e.max_brands, e.max_branches, p.name as plan_name
         FROM subscriptions s
         JOIN enterprises e ON e.id = s.enterprise_id
         JOIN subscription_plans p ON p.id = s.plan_id
         ORDER BY e.display_name ASC`
      )
      .all();
  } else {
    const entIds = auth.user.assignments.filter((a) => a.scopeType === 'enterprise' && a.enterpriseId).map((a) => a.enterpriseId!);
    if (!entIds.length) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    rows = db
      .prepare(
        `SELECT s.*, e.display_name, e.type as enterprise_type, e.max_brands, e.max_branches, p.name as plan_name
         FROM subscriptions s
         JOIN enterprises e ON e.id = s.enterprise_id
         JOIN subscription_plans p ON p.id = s.plan_id
         WHERE s.enterprise_id IN (${entIds.map(() => '?').join(',')})`
      )
      .all(...entIds);
  }

  const subscriptions = rows.map((s) => ({
    id: s.id,
    enterpriseId: s.enterprise_id,
    enterpriseName: s.display_name,
    enterpriseType: s.enterprise_type,
    planId: s.plan_id,
    planName: s.plan_name,
    billingCycle: s.billing_cycle,
    status: s.status,
    startDate: s.start_date,
    renewalDate: s.renewal_date,
    maxBrandsEntitlement: s.max_brands_entitlement,
    maxBranchesEntitlement: s.max_branches_entitlement,
    brandsUsed: (db.prepare(`SELECT COUNT(*) as c FROM brands WHERE enterprise_id = ? AND status != 'archived'`).get(s.enterprise_id) as any).c,
    branchesUsed: (db.prepare(`SELECT COUNT(*) as c FROM branches WHERE enterprise_id = ? AND status != 'archived'`).get(s.enterprise_id) as any).c,
    maxBrandsConfigured: s.max_brands,
    maxBranchesConfigured: s.max_branches,
    includedModules: JSON.parse(s.included_modules_json || '[]'),
    amountUsd: s.amount_usd,
    lastInvoiceNumber: s.last_invoice_number,
  }));

  res.json({ plans, subscriptions });
});

apiRouter.patch('/subscriptions/:subscriptionId', requireAuth, requirePermission('subscription.manage'), (req, res) => {
  const { subscriptionId } = req.params;
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId) as any;
  if (!sub) {
    res.status(404).json({ error: 'Subscription not found.' });
    return;
  }
  const parsed = z
    .object({
      planId: z.string().optional(),
      status: z.enum(['active', 'past_due', 'expiring', 'suspended']).optional(),
      billingCycle: z.enum(['monthly', 'annual']).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subscription update.' });
    return;
  }
  const d = parsed.data;
  const plan = d.planId
    ? (db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get(d.planId) as any)
    : (db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get(sub.plan_id) as any);
  if (!plan) {
    res.status(404).json({ error: 'Plan not found.' });
    return;
  }

  const cycle = d.billingCycle ?? sub.billing_cycle;
  const amount = cycle === 'annual' ? plan.annual_price_usd : plan.monthly_price_usd;
  db.prepare(
    `UPDATE subscriptions SET plan_id = ?, billing_cycle = ?, status = ?, max_brands_entitlement = ?, max_branches_entitlement = ?, included_modules_json = ?, amount_usd = ? WHERE id = ?`
  ).run(
    plan.id,
    cycle,
    d.status ?? sub.status,
    plan.max_brands,
    plan.max_branches,
    plan.included_modules_json,
    amount,
    subscriptionId
  );

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'subscription.update',
    resource: 'Subscription',
    resourceId: subscriptionId,
    enterpriseId: sub.enterprise_id,
    before: { planId: sub.plan_id, status: sub.status },
    after: { planId: plan.id, status: d.status ?? sub.status, billingCycle: cycle },
    ipAddress: getClientIp(req),
  });
  res.json({ success: true });
});

// ============================================================
// DOCUMENTS CENTER (WITH VALIDATED UPLOADS & AUDIT LOGGING)
// ============================================================

apiRouter.get('/documents', requireAuth, requirePermission('document.view'), (req, res) => {
  const auth = req.auth!;
  const { category, enterpriseId } = req.query as Record<string, string>;

  let sql = `SELECT d.*, e.display_name as enterprise_name, e.type as enterprise_type FROM documents d LEFT JOIN enterprises e ON e.id = d.enterprise_id WHERE d.archived = 0`;
  const params: any[] = [];

  if (!auth.isSuperAdmin) {
    const entIds = auth.user.assignments.filter((a) => a.enterpriseId).map((a) => a.enterpriseId!);
    if (!entIds.length) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    sql += ` AND d.enterprise_id IN (${entIds.map(() => '?').join(',')})`;
    params.push(...entIds);
  } else if (enterpriseId) {
    sql += ' AND d.enterprise_id = ?';
    params.push(enterpriseId);
  }

  const enterpriseType = req.query.enterpriseType as string | undefined;
  if (enterpriseType && (enterpriseType === 'holding_group' || enterpriseType === 'single_enterprise')) {
    sql += ' AND e.type = ?';
    params.push(enterpriseType);
  }

  if (category && category !== 'all') {
    sql += ' AND d.category = ?';
    params.push(category);
  }

  sql += ' ORDER BY d.version DESC, d.created_at DESC';
  const rows = db.prepare(sql).all(...params) as any[];
  const mapped = rows.map((d) => ({
    id: d.id,
    enterpriseId: d.enterprise_id,
    enterpriseName: d.enterprise_name,
    enterpriseType: d.enterprise_type || null,
    brandId: d.brand_id,
    branchId: d.branch_id,
    title: d.title,
    fileName: d.file_name,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    category: d.category,
    uploadedByName: d.uploaded_by_name,
    archived: Boolean(d.archived),
    contentPreview: d.content_preview,
    contractGroupId: d.contract_group_id || d.id,
    version: d.version || 1,
    contractStatus: d.contract_status || 'active',
    effectiveDate: d.effective_date || d.created_at,
    expiryDate: d.expiry_date || null,
    parentDocumentId: d.parent_document_id || null,
    createdAt: d.created_at,
  }));

  // Group versions by contract_group_id so the latest version carries full version history (v1, v2, ...)
  const byGroup = new Map<string, typeof mapped>();
  for (const doc of mapped) {
    const g = doc.contractGroupId || doc.id;
    const list = byGroup.get(g) || [];
    list.push(doc);
    byGroup.set(g, list);
  }
  const latestItems = Array.from(byGroup.values()).map((groupDocs) => {
    const sorted = [...groupDocs].sort((a, b) => b.version - a.version);
    return {
      ...sorted[0],
      versions: [...groupDocs].sort((a, b) => a.version - b.version),
    };
  });

  // Sort contracts so expiring/expired items surface prominently, then newest first
  const priority: Record<string, number> = { expired: 0, expiring_soon: 1, active: 2, superseded: 3 };
  latestItems.sort((a, b) => {
    const pa = priority[a.contractStatus] ?? 2;
    const pb = priority[b.contractStatus] ?? 2;
    if (pa !== pb) return pa - pb;
    return b.createdAt.localeCompare(a.createdAt);
  });

  res.json({ items: latestItems, allVersions: mapped });
});

apiRouter.post('/documents', requireAuth, requirePermission('document.upload'), (req, res) => {
  const parsed = z
    .object({
      title: z.string().min(2),
      fileName: z.string().min(3),
      mimeType: z.string().min(3),
      sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
      category: z.enum([
        'Enterprise Contract',
        'Enterprise Documents',
        'Legal Documents',
        'Brand Documents',
        'Business Documents',
        'Branch Documents',
        'Subscription Documents',
      ]),
      enterpriseId: z.string().nullable().optional(),
      contentPreview: z.string().optional().default(''),
      effectiveDate: z.string().optional(),
      expiryDate: z.string().optional(),
      fileHeaderBase64: z.string().optional(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a document title and attach a file under 10 MB.', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const ext = path.extname(d.fileName).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_MIMES.has(d.mimeType)) {
    res.status(400).json({ error: 'That file format is not supported. Please upload a PDF, DOCX, XLSX, PNG, or JPG file.' });
    return;
  }

  if (d.fileHeaderBase64) {
    const headerBuf = Buffer.from(d.fileHeaderBase64, 'base64');
    if (!validateFileMagicBytes(ext, headerBuf)) {
      res.status(400).json({ error: 'The file contents do not match its file extension. Please check the file and try again.' });
      return;
    }
  }

  const targetEntId = d.enterpriseId || req.auth!.user.primaryAssignment?.enterpriseId || null;
  if (targetEntId && !canAccessEnterprise(req.auth!, targetEntId)) {
    res.status(403).json({ error: 'You do not have permission to upload documents for that enterprise.' });
    return;
  }

  const docId = `doc-${crypto.randomBytes(4).toString('hex')}`;
  const groupId = `cg-${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const defaultExpiry = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO documents (
      id, enterprise_id, title, file_name, mime_type, size_bytes, category, uploaded_by_name, archived, content_preview,
      contract_group_id, version, contract_status, effective_date, expiry_date, parent_document_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, 'active', ?, ?, NULL, ?)`
  ).run(
    docId,
    targetEntId,
    d.title.trim(),
    path.basename(d.fileName),
    d.mimeType,
    d.sizeBytes,
    d.category,
    req.auth!.user.fullName,
    d.contentPreview || `Verified ${ext.toUpperCase()} contract (${Math.round(d.sizeBytes / 1024)} KB) stored with Version 1 tracking.`,
    groupId,
    d.effectiveDate || now,
    d.expiryDate || defaultExpiry,
    now
  );

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'document.upload',
    resource: 'Document',
    resourceId: docId,
    enterpriseId: targetEntId,
    after: { title: d.title, fileName: path.basename(d.fileName), category: d.category, version: 1 },
    ipAddress: getClientIp(req),
  });
  if (targetEntId) {
    recordActivityLog({
      scopeType: 'enterprise',
      scopeId: targetEntId,
      enterpriseId: targetEntId,
      actorName: req.auth!.user.fullName,
      activity: `Uploaded Version 1 contract "${d.title}"`,
      affectedResource: d.title,
    });
  }

  res.status(201).json({ id: docId, version: 1, contractGroupId: groupId });
});

apiRouter.post('/documents/:docId/renew', requireAuth, requirePermission('document.upload'), (req, res) => {
  const { docId } = req.params;
  const prev = db.prepare('SELECT * FROM documents WHERE id = ? AND archived = 0').get(docId) as any;
  if (!prev) {
    res.status(404).json({ error: 'We could not find the contract you want to renew.' });
    return;
  }
  if (prev.enterprise_id && !canAccessEnterprise(req.auth!, prev.enterprise_id)) {
    res.status(403).json({ error: 'You do not have permission to renew contracts for this enterprise.' });
    return;
  }

  const parsed = z
    .object({
      fileName: z.string().min(3),
      mimeType: z.string().min(3),
      sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
      fileHeaderBase64: z.string().optional(),
      effectiveDate: z.string().optional(),
      expiryDate: z.string().min(8),
      notes: z.string().optional().default(''),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Please attach the renewed contract file and select a new renewal expiry date.', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const ext = path.extname(d.fileName).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_MIMES.has(d.mimeType)) {
    res.status(400).json({ error: 'That file format is not supported. Please drop a PDF, DOCX, XLSX, PNG, or JPG file.' });
    return;
  }
  if (d.fileHeaderBase64) {
    const headerBuf = Buffer.from(d.fileHeaderBase64, 'base64');
    if (!validateFileMagicBytes(ext, headerBuf)) {
      res.status(400).json({ error: 'The file contents do not match its extension. Please upload a valid signed contract.' });
      return;
    }
  }

  const groupId = prev.contract_group_id || `cg-${prev.id}`;
  const maxVerRow = db
    .prepare('SELECT MAX(version) as v FROM documents WHERE contract_group_id = ?')
    .get(groupId) as any;
  const nextVersion = Math.max(prev.version || 1, maxVerRow?.v || 1) + 1;
  const newId = `doc-${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  db.transaction(() => {
    db.prepare(
      `UPDATE documents SET contract_group_id = ?, contract_status = 'superseded' WHERE id = ? OR contract_group_id = ?`
    ).run(groupId, prev.id, groupId);

    db.prepare(
      `INSERT INTO documents (
        id, enterprise_id, brand_id, branch_id, title, file_name, mime_type, size_bytes,
        category, uploaded_by_name, archived, content_preview,
        contract_group_id, version, contract_status, effective_date, expiry_date, parent_document_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'active', ?, ?, ?, ?)`
    ).run(
      newId,
      prev.enterprise_id,
      prev.brand_id,
      prev.branch_id,
      prev.title,
      path.basename(d.fileName),
      d.mimeType,
      d.sizeBytes,
      prev.category,
      req.auth!.user.fullName,
      d.notes.trim() || `Renewed Version ${nextVersion} contract replacing Version ${nextVersion - 1}.`,
      groupId,
      nextVersion,
      d.effectiveDate || now,
      d.expiryDate,
      prev.id,
      now
    );
  })();

  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'document.renew_contract',
    resource: 'Document',
    resourceId: newId,
    enterpriseId: prev.enterprise_id,
    before: { version: nextVersion - 1, status: prev.contract_status },
    after: { version: nextVersion, status: 'active', fileName: path.basename(d.fileName), expiryDate: d.expiryDate },
    ipAddress: getClientIp(req),
  });
  if (prev.enterprise_id) {
    recordActivityLog({
      scopeType: 'enterprise',
      scopeId: prev.enterprise_id,
      enterpriseId: prev.enterprise_id,
      actorName: req.auth!.user.fullName,
      activity: `Uploaded Renewed Contract Version ${nextVersion} for "${prev.title}"`,
      affectedResource: `${prev.title} (v${nextVersion})`,
    });
  }

  res.status(201).json({ id: newId, version: nextVersion, contractGroupId: groupId });
});

apiRouter.post('/documents/:docId/archive', requireAuth, requirePermission('document.archive'), (req, res) => {
  const { docId } = req.params;
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId) as any;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  if (doc.enterprise_id && !canAccessEnterprise(req.auth!, doc.enterprise_id)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare('UPDATE documents SET archived = 1 WHERE id = ?').run(docId);
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: req.auth!.user.primaryAssignment?.role || 'admin',
    action: 'document.archive',
    resource: 'Document',
    resourceId: docId,
    enterpriseId: doc.enterprise_id,
    ipAddress: getClientIp(req),
  });
  res.json({ success: true });
});

// ============================================================
// AUDIT LOGS (SUPER ADMIN ONLY) & SCOPED ACTIVITY LOGS
// ============================================================

apiRouter.get('/audit-logs', requireAuth, requirePermission('audit_log.view'), (req, res) => {
  const { search, result, action, enterpriseId } = req.query as Record<string, string>;
  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params: any[] = [];
  if (result && result !== 'all') {
    sql += ' AND result = ?';
    params.push(result);
  }
  if (action && action !== 'all') {
    sql += ' AND action LIKE ?';
    params.push(`%${action}%`);
  }
  if (enterpriseId && enterpriseId !== 'all') {
    sql += ' AND enterprise_id = ?';
    params.push(enterpriseId);
  }
  if (search) {
    sql += ' AND (LOWER(actor_name) LIKE ? OR LOWER(action) LIKE ? OR LOWER(resource) LIKE ? OR LOWER(correlation_id) LIKE ?)';
    const q = `%${search.toLowerCase()}%`;
    params.push(q, q, q, q);
  }
  sql += ' ORDER BY created_at DESC LIMIT 100';
  const rows = db.prepare(sql).all(...params) as any[];
  res.json({
    items: rows.map((a) => ({
      id: a.id,
      actorId: a.actor_id,
      actorName: a.actor_name,
      actorRole: a.actor_role,
      action: a.action,
      resource: a.resource,
      resourceId: a.resource_id,
      enterpriseId: a.enterprise_id,
      enterpriseName: a.enterprise_name,
      beforeJson: a.before_json,
      afterJson: a.after_json,
      result: a.result,
      ipAddress: a.ip_address,
      correlationId: a.correlation_id,
      createdAt: a.created_at,
    })),
    emailOutbox: db
      .prepare('SELECT * FROM email_outbox ORDER BY created_at DESC LIMIT 20')
      .all()
      .map((e: any) => ({
        id: e.id,
        recipientEmail: e.recipient_email,
        eventType: e.event_type,
        subject: e.subject,
        status: e.status,
        attempts: e.attempts,
        createdAt: e.created_at,
      })),
  });
});

apiRouter.get('/activity-logs', requireAuth, requirePermission('activity_log.view'), (req, res) => {
  const auth = req.auth!;
  let rows: any[] = [];
  if (auth.isSuperAdmin) {
    rows = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 80').all();
  } else {
    const clauses: string[] = [];
    const params: any[] = [];
    for (const a of auth.user.assignments) {
      if (a.scopeType === 'enterprise' && a.enterpriseId) {
        clauses.push('enterprise_id = ?');
        params.push(a.enterpriseId);
      } else if (a.scopeType === 'brand' && a.brandId) {
        clauses.push('brand_id = ?');
        params.push(a.brandId);
      } else if (a.scopeType === 'listing' && a.listingId) {
        clauses.push('listing_id = ?');
        params.push(a.listingId);
      }
    }
    if (!clauses.length) {
      res.json({ items: [] });
      return;
    }
    rows = db
      .prepare(`SELECT * FROM activity_logs WHERE ${clauses.join(' OR ')} ORDER BY created_at DESC LIMIT 60`)
      .all(...params);
  }
  res.json({
    items: rows.map((a) => ({
      id: a.id,
      scopeType: a.scope_type,
      scopeId: a.scope_id,
      enterpriseId: a.enterprise_id,
      brandId: a.brand_id,
      listingId: a.listing_id,
      actorName: a.actor_name,
      activity: a.activity,
      affectedResource: a.affected_resource,
      outcome: a.outcome,
      createdAt: a.created_at,
    })),
  });
});

// ============================================================
// REPORTS & CSV EXPORT (SCOPED & AUDITED)
// ============================================================

apiRouter.get('/reports/export', requireAuth, requirePermission('report.export'), (req, res) => {
  const auth = req.auth!;
  const scope = (req.query.scope as string) || 'enterprises';
  let csvLines: string[] = [];
  let filename = `meridian-${scope}-report.csv`;

  if (scope === 'enterprises') {
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only Super Admin can export global enterprise reports.' });
      return;
    }
    const items = (db.prepare(`SELECT * FROM enterprises WHERE status != 'archived'`).all() as any[]).map(mapEnterpriseRow);
    csvLines.push(['Enterprise ID', 'Display Name', 'Structure', 'Industry', 'Subscription', 'Status', 'City', 'Created'].join(','));
    for (const e of items) {
      csvLines.push(
        [e.code, e.displayName, e.type, e.primaryIndustryName, e.subscriptionPlanName, e.status, e.city, e.createdAt.slice(0, 10)]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
  } else if (scope === 'branches') {
    const entId = (req.query.enterpriseId as string) || auth.user.primaryAssignment?.enterpriseId || '';
    if (!entId || !canAccessEnterprise(auth, entId)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const branches = (db.prepare(`SELECT * FROM branches WHERE enterprise_id = ? AND status != 'archived'`).all(entId) as any[]).map(mapBranchRow);
    csvLines.push(['Branch', 'City', 'Headquarters', 'Manager', 'Status', 'Rooms', 'Occupancy %', 'Monthly Revenue USD'].join(','));
    for (const b of branches) {
      csvLines.push(
        [b.name, b.city, b.isHeadquarters ? 'Yes' : 'No', b.managerName || 'Unassigned', b.status, b.roomCount, b.occupancyRate, b.monthlyRevenue]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
  } else if (scope === 'audit') {
    if (!auth.isSuperAdmin) {
      res.status(403).json({ error: 'Only Super Admin can export global audit logs.' });
      return;
    }
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all() as any[];
    csvLines.push(['Correlation ID', 'Timestamp', 'Actor', 'Role', 'Action', 'Resource', 'Enterprise', 'Result'].join(','));
    for (const l of logs) {
      csvLines.push(
        [l.correlation_id, l.created_at, l.actor_name, l.actor_role, l.action, l.resource, l.enterprise_name || '-', l.result]
          .map(sanitizeCsvCell)
          .join(',')
      );
    }
  } else {
    // Listings report scoped to brand or enterprise
    const brandId = (req.query.brandId as string) || auth.user.primaryAssignment?.brandId;
    const entId = (req.query.enterpriseId as string) || auth.user.primaryAssignment?.enterpriseId;
    let listings: any[] = [];
    if (brandId && canAccessBrand(auth, brandId)) {
      listings = (db.prepare(`SELECT * FROM listings WHERE brand_id = ? AND status != 'archived'`).all(brandId) as any[]).map(mapListingRow);
    } else if (entId && canAccessEnterprise(auth, entId)) {
      listings = (db.prepare(`SELECT * FROM listings WHERE enterprise_id = ? AND status != 'archived'`).all(entId) as any[]).map(mapListingRow);
    }
    csvLines.push(['Listing Name', 'Ownership', 'Category', 'Location', 'Manager', 'Status'].join(','));
    for (const l of listings) {
      csvLines.push(
        [l.name, l.ownerType, l.category, l.location, l.managerName || 'Unassigned', l.status].map(sanitizeCsvCell).join(',')
      );
    }
  }

  recordAuditLog({
    actorId: auth.user.id,
    actorName: auth.user.fullName,
    actorRole: auth.user.primaryAssignment?.role || 'admin',
    action: 'report.export',
    resource: 'Report',
    resourceId: scope,
    enterpriseId: auth.user.primaryAssignment?.enterpriseId || null,
    ipAddress: getClientIp(req),
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csvLines.join('\n'));
});

// ============================================================
// GLOBAL COMMAND PALETTE SEARCH (STRICTLY SCOPED TO CALLER)
// ============================================================

apiRouter.get('/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const auth = req.auth!;
  if (!q) {
    res.json({ results: [] });
    return;
  }

  const results: Array<{ type: string; id: string; title: string; subtitle: string; route: string }> = [];
  const like = `%${q}%`;

  if (auth.isSuperAdmin) {
    const ents = db
      .prepare(`SELECT id, display_name, code, type FROM enterprises WHERE status != 'archived' AND (LOWER(display_name) LIKE ? OR LOWER(code) LIKE ?) LIMIT 6`)
      .all(like, like) as any[];
    for (const e of ents) {
      results.push({
        type: 'Enterprise',
        id: e.id,
        title: e.display_name,
        subtitle: `${e.code} · ${e.type === 'holding_group' ? 'Holding Group' : 'Single Enterprise'}`,
        route: `/platform/enterprises/${e.id}`,
      });
    }
    const inds = db
      .prepare(`SELECT id, name FROM industries WHERE archived = 0 AND LOWER(name) LIKE ? LIMIT 4`)
      .all(like) as any[];
    for (const i of inds) {
      results.push({
        type: 'Industry',
        id: i.id,
        title: i.name,
        subtitle: 'Industry classification',
        route: `/platform/industries?industry=${i.id}`,
      });
    }
  }

  // Scoped brands
  const allBrands = db.prepare(`SELECT id, name, category, enterprise_id FROM brands WHERE status != 'archived' AND LOWER(name) LIKE ? LIMIT 8`).all(like) as any[];
  for (const b of allBrands) {
    if (canAccessBrand(auth, b.id)) {
      results.push({
        type: 'Brand',
        id: b.id,
        title: b.name,
        subtitle: b.category,
        route: auth.isSuperAdmin ? `/platform/enterprises/${b.enterprise_id}` : `/brand/${b.id}/dashboard`,
      });
    }
  }

  // Scoped listings
  const allListings = db.prepare(`SELECT id, name, category, owner_type FROM listings WHERE status != 'archived' AND LOWER(name) LIKE ? LIMIT 8`).all(like) as any[];
  for (const l of allListings) {
    if (canAccessListing(auth, l.id)) {
      results.push({
        type: 'Listing',
        id: l.id,
        title: l.name,
        subtitle: `${l.category} · ${l.owner_type === 'owned' ? 'Owned' : 'Linked Independent'}`,
        route: `/listing/${l.id}/dashboard`,
      });
    }
  }

  // Scoped branches
  const allBranches = db.prepare(`SELECT id, name, city, enterprise_id FROM branches WHERE status != 'archived' AND (LOWER(name) LIKE ? OR LOWER(city) LIKE ?) LIMIT 8`).all(like, like) as any[];
  for (const br of allBranches) {
    if (canAccessBranch(auth, br.id)) {
      results.push({
        type: 'Branch',
        id: br.id,
        title: br.name,
        subtitle: br.city,
        route: `/enterprise/${br.enterprise_id}/branches`,
      });
    }
  }

  // Scoped documents
  const allDocs = db.prepare(`SELECT id, title, category, enterprise_id FROM documents WHERE archived = 0 AND LOWER(title) LIKE ? LIMIT 6`).all(like) as any[];
  for (const doc of allDocs) {
    if (auth.isSuperAdmin || (doc.enterprise_id && canAccessEnterprise(auth, doc.enterprise_id))) {
      results.push({
        type: 'Document',
        id: doc.id,
        title: doc.title,
        subtitle: doc.category,
        route: auth.isSuperAdmin ? '/platform/documents' : `/enterprise/${doc.enterprise_id}/documents`,
      });
    }
  }

  res.json({ results: results.slice(0, 15) });
});

// ============================================================
// NOTIFICATIONS, ACCOUNT SETTINGS, SESSIONS & TUTORIAL PROGRESS
// ============================================================

apiRouter.get('/notifications', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(req.auth!.user.id) as any[];
  res.json({
    items: rows.map((n) => ({
      id: n.id,
      userId: n.user_id,
      category: n.category,
      title: n.title,
      message: n.message,
      targetRoute: n.target_route,
      read: Boolean(n.read),
      createdAt: n.created_at,
    })),
  });
});

apiRouter.post('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.auth!.user.id);
  res.json({ success: true });
});

apiRouter.post('/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.auth!.user.id);
  res.json({ success: true });
});

apiRouter.patch('/account/profile', requireAuth, (req, res) => {
  const parsed = z
    .object({
      fullName: z.string().min(2).optional(),
      phone: z.string().optional(),
      jobTitle: z.string().optional(),
      themePreference: z.enum(['light', 'dark', 'system']).optional(),
      language: z.string().optional(),
      timezone: z.string().optional(),
      dateFormat: z.string().optional(),
      numberFormat: z.string().optional(),
      mfaEnabled: z.boolean().optional(),
      notificationPrefs: z
        .object({
          email: z.boolean(),
          security: z.boolean(),
          operational: z.boolean(),
          assignments: z.boolean(),
        })
        .optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid account settings payload.' });
    return;
  }

  const u = req.auth!.user;
  const d = parsed.data;
  // Never allow modifying own role, scope, or permissions here
  db.prepare(
    `UPDATE users SET
      full_name = ?, phone = ?, job_title = ?, theme_preference = ?,
      language = ?, timezone = ?, date_format = ?, number_format = ?,
      mfa_enabled = ?, notification_prefs = ?
     WHERE id = ?`
  ).run(
    d.fullName ?? u.fullName,
    d.phone ?? u.phone,
    d.jobTitle ?? u.jobTitle,
    d.themePreference ?? u.themePreference,
    d.language ?? u.language,
    d.timezone ?? u.timezone,
    d.dateFormat ?? u.dateFormat,
    d.numberFormat ?? u.numberFormat,
    d.mfaEnabled !== undefined ? (d.mfaEnabled ? 1 : 0) : u.mfaEnabled ? 1 : 0,
    JSON.stringify(d.notificationPrefs ?? u.notificationPrefs),
    u.id
  );

  if (d.mfaEnabled !== undefined && d.mfaEnabled !== u.mfaEnabled) {
    queueEmailNotification(u.email, 'mfa_changed', `Multi-factor authentication was ${d.mfaEnabled ? 'enabled' : 'disabled'}`);
    recordAuditLog({
      actorId: u.id,
      actorName: u.fullName,
      actorRole: u.primaryAssignment?.role || 'user',
      action: 'security.mfa_updated',
      resource: 'User',
      resourceId: u.id,
      after: { mfaEnabled: d.mfaEnabled },
      ipAddress: getClientIp(req),
    });
  }

  res.json({ user: loadUserProfile(u.id) });
});

apiRouter.post('/account/change-password', requireAuth, (req, res) => {
  const parsed = z
    .object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(12),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide current password and a new password of at least 12 characters.' });
    return;
  }
  const pwErr = validatePermanentPassword(parsed.data.newPassword);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }
  const uRow = db.prepare('SELECT password_hash, email, full_name FROM users WHERE id = ?').get(req.auth!.user.id) as any;
  if (!uRow?.password_hash || !verifySecret(parsed.data.currentPassword, uRow.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashSecret(parsed.data.newPassword), req.auth!.user.id);
  queueEmailNotification(uRow.email, 'password_changed', 'Your Meridian Enterprise password was changed');
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: uRow.full_name,
    actorRole: req.auth!.user.primaryAssignment?.role || 'user',
    action: 'security.password_changed',
    resource: 'User',
    resourceId: req.auth!.user.id,
    ipAddress: getClientIp(req),
  });
  res.json({ success: true });
});

apiRouter.get('/account/sessions', requireAuth, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC')
    .all(req.auth!.user.id) as any[];
  res.json({
    items: rows.map((s) => ({
      id: s.id,
      deviceLabel: s.device_label,
      ipAddress: s.ip_address,
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      current: s.id === req.auth!.sessionId,
    })),
  });
});

apiRouter.post('/account/sessions/revoke-others', requireAuth, (req, res) => {
  db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL').run(
    new Date().toISOString(),
    req.auth!.user.id,
    req.auth!.sessionId
  );
  res.json({ success: true });
});

apiRouter.post('/account/tutorial', requireAuth, (req, res) => {
  const parsed = z.object({ completed: z.boolean(), currentStep: z.number().int().min(0).max(10) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tutorial state.' });
    return;
  }
  db.prepare(
    `INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET completed = excluded.completed, current_step = excluded.current_step, updated_at = excluded.updated_at`
  ).run(req.auth!.user.id, parsed.data.completed ? 1 : 0, parsed.data.currentStep, new Date().toISOString());
  res.json({ success: true });
});

// Platform Settings (Super Admin)
apiRouter.get('/platform/settings', requireAuth, requirePermission('platform.settings'), (_req, res) => {
  const row = db.prepare(`SELECT value_json FROM platform_settings WHERE key = 'governance'`).get() as any;
  res.json({ settings: row ? JSON.parse(row.value_json) : {} });
});

apiRouter.patch('/platform/settings', requireAuth, requirePermission('platform.settings'), (req, res) => {
  const parsed = z
    .object({
      platformName: z.string().min(2),
      tempCredentialExpiryHours: z.number().int().min(4).max(168),
      sessionTimeoutMinutes: z.number().int().min(15).max(129600),
      enforceMfaForSuperAdmin: z.boolean(),
      maxBrandsHardLimit: z.number().int().min(1).max(200),
      maxBranchesHardLimit: z.number().int().min(1).max(500),
      auditRetentionDays: z.number().int().min(90).max(3650),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid platform governance configuration.' });
    return;
  }
  db.prepare(`INSERT OR REPLACE INTO platform_settings (key, value_json, updated_at) VALUES ('governance', ?, ?)`).run(
    JSON.stringify(parsed.data),
    new Date().toISOString()
  );
  recordAuditLog({
    actorId: req.auth!.user.id,
    actorName: req.auth!.user.fullName,
    actorRole: 'Super Admin',
    action: 'platform.settings_update',
    resource: 'PlatformSettings',
    resourceId: 'governance',
    after: parsed.data,
    ipAddress: getClientIp(req),
  });
  res.json({ settings: parsed.data });
});
