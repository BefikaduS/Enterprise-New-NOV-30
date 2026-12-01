import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { hashSecret, ROLE_DEFAULT_PERMISSIONS } from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'meridian.db');
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      job_title TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      account_status TEXT NOT NULL DEFAULT 'active',
      invitation_status TEXT NOT NULL DEFAULT 'activated',
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      theme_preference TEXT NOT NULL DEFAULT 'light',
      language TEXT NOT NULL DEFAULT 'English (US)',
      timezone TEXT NOT NULL DEFAULT 'Africa/Addis_Ababa (EAT)',
      date_format TEXT NOT NULL DEFAULT 'MMM D, YYYY',
      number_format TEXT NOT NULL DEFAULT '1,234.56',
      notification_prefs TEXT NOT NULL DEFAULT '{"email":true,"security":true,"operational":true,"assignments":true}',
      last_active_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_assignments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      scope_type TEXT NOT NULL,
      scope_id TEXT,
      scope_name TEXT NOT NULL,
      enterprise_id TEXT,
      brand_id TEXT,
      listing_id TEXT,
      branch_id TEXT,
      permissions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS temporary_credentials (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      revoked_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      device_label TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS industries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS industry_subcategories (
      id TEXT PRIMARY KEY,
      industry_id TEXT NOT NULL REFERENCES industries(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      audience TEXT NOT NULL,
      monthly_price_usd INTEGER NOT NULL,
      annual_price_usd INTEGER NOT NULL,
      max_brands INTEGER NOT NULL,
      max_branches INTEGER NOT NULL,
      included_modules_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enterprises (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      legal_name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      type TEXT NOT NULL,
      legal_entity_type TEXT NOT NULL DEFAULT 'Private Limited Company (PLC)',
      logo_url TEXT,
      social_links_json TEXT NOT NULL DEFAULT '{}',
      head_office_name TEXT NOT NULL,
      primary_industry_id TEXT REFERENCES industries(id),
      subcategory_id TEXT REFERENCES industry_subcategories(id),
      primary_category TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      website TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      suspension_reason TEXT,
      max_brands INTEGER NOT NULL DEFAULT 1,
      max_branches INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      enterprise_id TEXT NOT NULL UNIQUE REFERENCES enterprises(id) ON DELETE CASCADE,
      plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
      billing_cycle TEXT NOT NULL DEFAULT 'annual',
      status TEXT NOT NULL DEFAULT 'active',
      start_date TEXT NOT NULL,
      renewal_date TEXT NOT NULL,
      max_brands_entitlement INTEGER NOT NULL,
      max_branches_entitlement INTEGER NOT NULL,
      included_modules_json TEXT NOT NULL,
      amount_usd INTEGER NOT NULL,
      last_invoice_number TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      industry_id TEXT NOT NULL REFERENCES industries(id),
      subcategory_id TEXT REFERENCES industry_subcategories(id),
      description TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      cover_image TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      assigned_admin_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL,
      enterprise_id TEXT REFERENCES enterprises(id) ON DELETE SET NULL,
      owner_type TEXT NOT NULL,
      independent_owner_name TEXT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      cover_image TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      enabled_modules_json TEXT NOT NULL DEFAULT '[]',
      manager_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS listing_relationships (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      target_brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      target_enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL DEFAULT 'linked_partner',
      approved_permissions_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'approved',
      approved_by_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS linking_requests (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      target_brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      target_enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      requested_relationship TEXT NOT NULL,
      requested_data_visibility_json TEXT NOT NULL,
      requested_permissions_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      decision_reason TEXT,
      decided_by_name TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS branches (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      country TEXT NOT NULL,
      address TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      is_headquarters INTEGER NOT NULL DEFAULT 0,
      manager_id TEXT REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'active',
      room_count INTEGER NOT NULL DEFAULT 80,
      occupancy_rate INTEGER NOT NULL DEFAULT 78,
      monthly_revenue INTEGER NOT NULL DEFAULT 185000,
      enabled_services_json TEXT NOT NULL DEFAULT '["Rooms & Inventory","Guest Bookings","Dining & Events"]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      enterprise_id TEXT REFERENCES enterprises(id) ON DELETE CASCADE,
      brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL,
      branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      category TEXT NOT NULL,
      uploaded_by_name TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      content_preview TEXT NOT NULL DEFAULT '',
      contract_group_id TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      contract_status TEXT NOT NULL DEFAULT 'active',
      effective_date TEXT,
      expiry_date TEXT,
      parent_document_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menus (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      menu_type TEXT NOT NULL DEFAULT 'main',
      availability_schedule TEXT NOT NULL DEFAULT 'Daily · 12:00 – 22:30',
      start_date TEXT,
      end_date TEXT,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_categories (
      id TEXT PRIMARY KEY,
      menu_id TEXT NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      menu_id TEXT NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'ETB',
      image_url TEXT,
      available INTEGER NOT NULL DEFAULT 1,
      dietary_tags_json TEXT NOT NULL DEFAULT '[]',
      prep_notes TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      party_size INTEGER NOT NULL,
      reservation_date TEXT NOT NULL,
      reservation_time TEXT NOT NULL,
      table_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      special_requests TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS operating_hours (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      day_of_week TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL,
      close_time TEXT NOT NULL,
      service_notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      target_route TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      enterprise_id TEXT,
      enterprise_name TEXT,
      before_json TEXT,
      after_json TEXT,
      result TEXT NOT NULL DEFAULT 'success',
      ip_address TEXT NOT NULL DEFAULT '10.24.0.14',
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      enterprise_id TEXT,
      brand_id TEXT,
      listing_id TEXT,
      actor_name TEXT NOT NULL,
      activity TEXT NOT NULL,
      affected_resource TEXT NOT NULL,
      outcome TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tutorial_progress (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      completed INTEGER NOT NULL DEFAULT 0,
      current_step INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_outbox (
      id TEXT PRIMARY KEY,
      recipient_email TEXT NOT NULL,
      event_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'delivered',
      attempts INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brand_public_listings (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL UNIQUE REFERENCES brands(id) ON DELETE CASCADE,
      enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      relative_location TEXT NOT NULL DEFAULT '',
      latitude REAL,
      longitude REAL,
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      social_links_json TEXT NOT NULL DEFAULT '{}',
      manager_id TEXT REFERENCES users(id),
      opening_hours_json TEXT NOT NULL DEFAULT '[]',
      amenities_json TEXT NOT NULL DEFAULT '[]',
      featured_services_json TEXT NOT NULL DEFAULT '[]',
      cover_image TEXT,
      gallery_images_json TEXT NOT NULL DEFAULT '[]',
      video_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      created_by_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brand_designs (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      template_id TEXT NOT NULL,
      template_name TEXT NOT NULL,
      title TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'draft',
      blocks_json TEXT NOT NULL DEFAULT '[]',
      theme_config_json TEXT NOT NULL DEFAULT '{}',
      linked_listing_ids_json TEXT NOT NULL DEFAULT '[]',
      decision_reason TEXT,
      decided_by_name TEXT,
      decided_at TEXT,
      submitted_by_name TEXT,
      submitted_at TEXT,
      parent_design_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS brand_design_change_requests (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
      enterprise_id TEXT NOT NULL REFERENCES enterprises(id) ON DELETE CASCADE,
      design_id TEXT REFERENCES brand_designs(id) ON DELETE SET NULL,
      requested_by_id TEXT NOT NULL REFERENCES users(id),
      requested_by_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      details TEXT NOT NULL,
      target_section TEXT NOT NULL DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'open',
      resolution_note TEXT,
      resolved_by_name TEXT,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Ensure contract versioning columns exist on pre-existing SQLite databases
  const docCols = (db.prepare('PRAGMA table_info(documents)').all() as any[]).map((c) => c.name);
  const addColIfMissing = (name: string, def: string) => {
    if (!docCols.includes(name)) {
      db.exec(`ALTER TABLE documents ADD COLUMN ${name} ${def}`);
    }
  };
  addColIfMissing('contract_group_id', 'TEXT');
  addColIfMissing('version', 'INTEGER NOT NULL DEFAULT 1');
  addColIfMissing('contract_status', `TEXT NOT NULL DEFAULT 'active'`);
  addColIfMissing('effective_date', 'TEXT');
  addColIfMissing('expiry_date', 'TEXT');
  addColIfMissing('parent_document_id', 'TEXT');

  // Ensure legal_entity_type, logo_url, and social_links_json exist on pre-existing enterprises tables
  const entCols = (db.prepare('PRAGMA table_info(enterprises)').all() as any[]).map((c) => c.name);
  const addEntColIfMissing = (name: string, def: string) => {
    if (!entCols.includes(name)) {
      db.exec(`ALTER TABLE enterprises ADD COLUMN ${name} ${def}`);
    }
  };
  addEntColIfMissing('legal_entity_type', `TEXT NOT NULL DEFAULT 'Private Limited Company (PLC)'`);
  addEntColIfMissing('logo_url', 'TEXT');
  addEntColIfMissing('social_links_json', `TEXT NOT NULL DEFAULT '{}'`);

  // Backfill sensible legal_entity_type labels on pre-existing seeded rows
  db.exec(`
    UPDATE enterprises
    SET legal_entity_type = CASE
      WHEN type = 'holding_group' THEN 'Holding Group'
      WHEN legal_name LIKE '%S.C.%' OR legal_name LIKE '%Share Company%' THEN 'Share Company (S.C.)'
      WHEN legal_name LIKE '%P.L.C.%' OR legal_name LIKE '%PLC%' THEN 'Private Limited Company (PLC)'
      ELSE legal_entity_type
    END
    WHERE legal_entity_type = 'Private Limited Company (PLC)' AND (type = 'holding_group' OR legal_name LIKE '%S.C.%' OR legal_name LIKE '%Share Company%');
  `);

  // Ensure subcategory_id exists on pre-existing brands tables
  const brandCols = (db.prepare('PRAGMA table_info(brands)').all() as any[]).map((c) => c.name);
  if (!brandCols.includes('subcategory_id')) {
    db.exec('ALTER TABLE brands ADD COLUMN subcategory_id TEXT REFERENCES industry_subcategories(id)');
  }

  // Ensure relative_location, latitude, longitude exist on enterprises, branches, and listings
  const addLocationCols = (table: string) => {
    const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map((c) => c.name);
    if (!cols.includes('relative_location')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN relative_location TEXT NOT NULL DEFAULT ''`);
    }
    if (!cols.includes('latitude')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN latitude REAL`);
    }
    if (!cols.includes('longitude')) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN longitude REAL`);
    }
  };
  addLocationCols('enterprises');
  addLocationCols('branches');
  addLocationCols('listings');

  // Ensure user_sessions stores active_assignment_id for seamless multi-brand/branch operation switching
  const sessionCols = (db.prepare(`PRAGMA table_info(user_sessions)`).all() as any[]).map((c) => c.name);
  if (!sessionCols.includes('active_assignment_id')) {
    db.exec('ALTER TABLE user_sessions ADD COLUMN active_assignment_id TEXT');
  }

  // Ensure branches supports allow_brand_creation switch and brands supports branch_id facility link
  const branchCols = (db.prepare(`PRAGMA table_info(branches)`).all() as any[]).map((c) => c.name);
  if (!branchCols.includes('allow_brand_creation')) {
    db.exec('ALTER TABLE branches ADD COLUMN allow_brand_creation INTEGER NOT NULL DEFAULT 0');
  }
  const brandExtraCols = (db.prepare(`PRAGMA table_info(brands)`).all() as any[]).map((c) => c.name);
  if (!brandExtraCols.includes('branch_id')) {
    db.exec('ALTER TABLE brands ADD COLUMN branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS unassigned_dismissals (
      scope_type TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      dismissed_by TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (scope_type, scope_id)
    );
  `);
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function todayIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function getWorkspaceDataMode(): 'demo' | 'clean' {
  try {
    const row = db
      .prepare(`SELECT value_json FROM platform_settings WHERE key = 'data_mode'`)
      .get() as { value_json?: string } | undefined;
    if (row?.value_json) {
      const parsed = JSON.parse(row.value_json);
      if (parsed?.mode === 'clean') return 'clean';
      if (parsed?.mode === 'demo') return 'demo';
    }
  } catch {
    // ignore
  }
  const existing = db.prepare('SELECT COUNT(*) as c FROM enterprises').get() as { c: number };
  return existing.c === 0 ? 'clean' : 'demo';
}

export function seedDatabase(forceReset = false): void {
  initSchema();

  if (!forceReset) {
    const modeRow = db
      .prepare(`SELECT value_json FROM platform_settings WHERE key = 'data_mode'`)
      .get() as { value_json?: string } | undefined;
    if (modeRow?.value_json) {
      try {
        if (JSON.parse(modeRow.value_json)?.mode === 'clean') {
          return;
        }
      } catch {
        // ignore
      }
    }
  }

  const existing = db.prepare('SELECT COUNT(*) as c FROM enterprises').get() as { c: number };
  const hasContracts = db
    .prepare(`SELECT COUNT(*) as c FROM documents WHERE category = 'Enterprise Contract' AND contract_group_id IS NOT NULL`)
    .get() as { c: number };
  if (existing.c > 0 && hasContracts.c > 0 && !forceReset) {
    return;
  }

  const runSeed = db.transaction(() => {
    if (forceReset || existing.c > 0) {
      const tables = [
        'unassigned_dismissals',
        'brand_design_change_requests',
        'brand_designs',
        'brand_public_listings',
        'idempotency_keys',
        'email_outbox',
        'tutorial_progress',
        'activity_logs',
        'audit_logs',
        'notifications',
        'operating_hours',
        'reservations',
        'menu_items',
        'menu_categories',
        'menus',
        'documents',
        'branches',
        'linking_requests',
        'listing_relationships',
        'listings',
        'brands',
        'subscriptions',
        'enterprises',
        'subscription_plans',
        'industry_subcategories',
        'industries',
        'user_sessions',
        'password_reset_tokens',
        'temporary_credentials',
        'role_assignments',
        'users',
        'platform_settings',
      ];
      for (const t of tables) {
        db.exec(`DELETE FROM ${t}`);
      }
    }

    const demoPasswordHash = hashSecret('MeridianDemo!2026');

    // 1. Platform Settings
    const insertSetting = db.prepare(
      'INSERT OR REPLACE INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    );
    insertSetting.run(
      'governance',
      JSON.stringify({
        platformName: 'Meridian Enterprise',
        tempCredentialExpiryHours: 48,
        sessionTimeoutMinutes: 43200,
        enforceMfaForSuperAdmin: true,
        maxBrandsHardLimit: 50,
        maxBranchesHardLimit: 100,
        auditRetentionDays: 2555,
      }),
      daysAgo(15)
    );
    insertSetting.run('data_mode', JSON.stringify({ mode: 'demo' }), new Date().toISOString());

    // 2. Industries (11 groups matching Section 5.3)
    const industrySeed: Array<{
      id: string;
      name: string;
      description: string;
      subs: string[];
    }> = [
      {
        id: 'ind-fin',
        name: 'Financial Services & Banks',
        description: 'Regulated commercial banks, retail and private banks, microfinance, insurance, and capital market institutions.',
        subs: [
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
        id: 'ind-tel',
        name: 'Telecommunications & Technology',
        description: 'Network operators, fiber broadband, enterprise cloud, and digital platforms.',
        subs: ['Telecommunications', 'Internet Service Providers', 'Software and IT', 'Digital Services'],
      },
      {
        id: 'ind-real',
        name: 'Real Estate & Construction',
        description: 'Commercial and residential development, property management, and civil works.',
        subs: ['Real Estate Development', 'Property Management', 'Construction', 'Architecture and Engineering'],
      },
      {
        id: 'ind-hosp',
        name: 'Hospitality & Tourism',
        description: 'Hotels, resorts, fine dining restaurants, travel operators, and leisure destinations.',
        subs: ['Hotels and Resorts', 'Restaurants and Fine Dining', 'Travel and Tourism', 'Leisure and Recreation'],
      },
      {
        id: 'ind-fb',
        name: 'Food & Beverage',
        description: 'Food processing, beverage bottling, wholesale distribution, and culinary retail.',
        subs: ['Food Manufacturing', 'Beverage Production', 'Distribution', 'Retail Food'],
      },
      {
        id: 'ind-health',
        name: 'Healthcare',
        description: 'Hospitals, specialty clinics, pharmaceutical suppliers, and diagnostics.',
        subs: ['Hospitals', 'Clinics', 'Pharmaceuticals', 'Diagnostic Services'],
      },
      {
        id: 'ind-retail',
        name: 'Retail & Commerce',
        description: 'Supermarket chains, consumer retail networks, wholesale trade, and e-commerce.',
        subs: ['Supermarkets', 'Consumer Retail', 'Wholesale and Distribution', 'E-commerce'],
      },
      {
        id: 'ind-edu',
        name: 'Education',
        description: 'Academic campuses, private schools, universities, and vocational training centers.',
        subs: ['Schools', 'Universities', 'Training Institutions'],
      },
      {
        id: 'ind-trans',
        name: 'Transportation & Logistics',
        description: 'Aviation, freight forwarding, regional transport, and bonded warehousing.',
        subs: ['Airlines', 'Logistics', 'Transportation', 'Warehousing'],
      },
      {
        id: 'ind-mfg',
        name: 'Manufacturing & Industry',
        description: 'Industrial plants, automotive assembly, textiles, and raw material processing.',
        subs: ['Industrial Manufacturing', 'Automotive', 'Textile and Apparel', 'Industrial Processing'],
      },
      {
        id: 'ind-prof',
        name: 'Professional Services',
        description: 'Management consulting, corporate law, auditing, and enterprise advisory.',
        subs: ['Consulting', 'Legal Services', 'Accounting', 'Business Services'],
      },
    ];

    const insertInd = db.prepare(
      'INSERT INTO industries (id, name, description, sort_order, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    );
    const insertSub = db.prepare(
      'INSERT INTO industry_subcategories (id, industry_id, name, sort_order, archived) VALUES (?, ?, ?, ?, 0)'
    );

    industrySeed.forEach((ind, idx) => {
      insertInd.run(ind.id, ind.name, ind.description, idx + 1, daysAgo(180));
      ind.subs.forEach((subName, sIdx) => {
        insertSub.run(`${ind.id}-sub-${sIdx + 1}`, ind.id, subName, sIdx + 1);
      });
    });

    // 3. Subscription Plans
    const insertPlan = db.prepare(
      `INSERT INTO subscription_plans
       (id, name, audience, monthly_price_usd, annual_price_usd, max_brands, max_branches, included_modules_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertPlan.run(
      'plan-growth',
      'Enterprise Growth',
      'For single-brand organizations operating up to 5 locations',
      890,
      8900,
      2,
      5,
      JSON.stringify(['Brand Profile', 'Branch Directory', 'Documents', 'Standard Analytics'])
    );
    insertPlan.run(
      'plan-scale',
      'Multi-Branch Scale',
      'For national single enterprises with regional branch operations',
      1850,
      18500,
      3,
      15,
      JSON.stringify(['Brand Profile', 'Branch Operations', 'HQ Governance', 'Hospitality & Bookings', 'Document Center', 'Executive Exports'])
    );
    insertPlan.run(
      'plan-sovereign',
      'Holding Sovereign',
      'For diversified holding groups managing multiple independent brands',
      3900,
      39000,
      12,
      40,
      JSON.stringify(['Multi-Brand Governance', 'Owned & Linked Listings', 'Fine Dining & Spa Modules', 'Custom RBAC', 'Document Vault', 'Priority Audit Exports'])
    );

    // 4. Enterprises (4 Holding Groups + 12 Single Enterprises = 16 total, 2 suspended)
    const enterprisesSeed = [
      // 4 Holding Groups
      {
        id: 'ent-midroc',
        code: 'ENT-HG-001',
        legalName: 'MIDROC Investment Group PLC',
        displayName: 'MIDROC',
        type: 'holding_group',
        headOfficeName: 'MIDROC Head Office',
        ind: 'ind-hosp',
        sub: 'ind-hosp-sub-1',
        cat: 'Diversified Holding — Hospitality & Beverage',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Nani Building, Bole Sub-City, Addis Ababa',
        website: 'https://midroc.demo.enterprise.local',
        email: 'governance@midroc.demo.enterprise.local',
        phone: '+251 11 551 0020',
        desc: 'Flagship multi-sector holding group overseeing luxury hospitality, beverage manufacturing, and partner venues across East Africa.',
        status: 'active',
        suspReason: null,
        maxBrands: 8,
        maxBranches: 0,
        planId: 'plan-sovereign',
        subStatus: 'active',
        createdDaysAgo: 142,
      },
      {
        id: 'ent-awash',
        code: 'ENT-HG-002',
        legalName: 'Awash Capital Holding S.C.',
        displayName: 'Awash Capital Group',
        type: 'holding_group',
        headOfficeName: 'Awash Capital Head Office',
        ind: 'ind-fin',
        sub: 'ind-fin-sub-1',
        cat: 'Financial Holding Group',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Ras Abebe Aregay Street, Kirkos, Addis Ababa',
        website: 'https://awashcapital.demo.enterprise.local',
        email: 'office@awashcapital.demo.enterprise.local',
        phone: '+251 11 557 0100',
        desc: 'Financial services holding group governing commercial banking, insurance underwriting, and microfinance subsidiaries.',
        status: 'active',
        suspReason: null,
        maxBrands: 6,
        maxBranches: 0,
        planId: 'plan-sovereign',
        subStatus: 'active',
        createdDaysAgo: 128,
      },
      {
        id: 'ent-horizon',
        code: 'ENT-HG-003',
        legalName: 'EthioHorizon Digital Holdings Ltd',
        displayName: 'EthioHorizon Holdings',
        type: 'holding_group',
        headOfficeName: 'EthioHorizon Head Office',
        ind: 'ind-tel',
        sub: 'ind-tel-sub-1',
        cat: 'Telecom & Cloud Infrastructure',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'ICT Park, Bole Lemi, Addis Ababa',
        website: 'https://ethiohorizon.demo.enterprise.local',
        email: 'board@ethiohorizon.demo.enterprise.local',
        phone: '+251 11 667 4400',
        desc: 'Technology holding group operating regional fiber connectivity, enterprise cloud hosting, and digital settlement brands.',
        status: 'active',
        suspReason: null,
        maxBrands: 4,
        maxBranches: 0,
        planId: 'plan-sovereign',
        subStatus: 'expiring',
        createdDaysAgo: 96,
      },
      {
        id: 'ent-abyssinia',
        code: 'ENT-HG-004',
        legalName: 'Abyssinia Industrial Holdings S.C.',
        displayName: 'Abyssinia Industrial Group',
        type: 'holding_group',
        headOfficeName: 'Abyssinia Industrial Head Office',
        ind: 'ind-mfg',
        sub: 'ind-mfg-sub-1',
        cat: 'Heavy Manufacturing Holding',
        country: 'Ethiopia',
        city: 'Adama',
        address: 'Industrial Corridor Zone B, Adama',
        website: 'https://abyssiniaind.demo.enterprise.local',
        email: 'compliance@abyssiniaind.demo.enterprise.local',
        phone: '+251 22 111 8900',
        desc: 'Industrial conglomerate managing steel fabrication and cement production brands.',
        status: 'suspended',
        suspReason: 'Pending annual compliance attestation and overdue Q3 subscription settlement.',
        maxBrands: 5,
        maxBranches: 0,
        planId: 'plan-sovereign',
        subStatus: 'suspended',
        createdDaysAgo: 112,
      },

      // 12 Single Enterprises
      {
        id: 'ent-haile',
        code: 'ENT-SE-001',
        legalName: 'Haile Hotels & Resorts PLC',
        displayName: 'Haile Resort',
        type: 'single_enterprise',
        headOfficeName: 'Haile Resort Head Office',
        ind: 'ind-hosp',
        sub: 'ind-hosp-sub-1',
        cat: 'Hotels and Resorts',
        country: 'Ethiopia',
        city: 'Hawassa',
        address: 'Lake Hawassa Shoreline Boulevard, Hawassa',
        website: 'https://haileresort.demo.enterprise.local',
        email: 'headoffice@haileresort.demo.enterprise.local',
        phone: '+251 46 220 9000',
        desc: 'Premier Ethiopian resort hospitality enterprise anchored by its Hawassa lakefront headquarters with destination properties nationwide.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 6,
        planId: 'plan-scale',
        subStatus: 'active',
        createdDaysAgo: 135,
      },
      {
        id: 'ent-kuriftu',
        code: 'ENT-SE-002',
        legalName: 'Kuriftu Resort & Spa Enterprise PLC',
        displayName: 'Kuriftu Resorts & Spa',
        type: 'single_enterprise',
        headOfficeName: 'Kuriftu Head Office',
        ind: 'ind-hosp',
        sub: 'ind-hosp-sub-1',
        cat: 'Hotels and Resorts',
        country: 'Ethiopia',
        city: 'Bishoftu',
        address: 'Lake Kuriftu Rim, Bishoftu',
        website: 'https://kuriftu.demo.enterprise.local',
        email: 'admin@kuriftu.demo.enterprise.local',
        phone: '+251 11 433 8822',
        desc: 'Boutique crater-lake resort and wellness destination operating retreats across Bishoftu, Bahir Dar, and Entoto.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 5,
        planId: 'plan-scale',
        subStatus: 'active',
        createdDaysAgo: 120,
      },
      {
        id: 'ent-dashen',
        code: 'ENT-SE-003',
        legalName: 'Dashen Commercial Bank S.C.',
        displayName: 'Dashen Bank',
        type: 'single_enterprise',
        headOfficeName: 'Dashen Bank Head Office',
        ind: 'ind-fin',
        sub: 'ind-fin-sub-1',
        cat: 'Commercial Banking',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Sudan Street, Lideta, Addis Ababa',
        website: 'https://dashen.demo.enterprise.local',
        email: 'directory@dashen.demo.enterprise.local',
        phone: '+251 11 518 0300',
        desc: 'Commercial banking enterprise managing branch directory locations, ATM access points, and customer service channels.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 12,
        planId: 'plan-scale',
        subStatus: 'active',
        createdDaysAgo: 118,
      },
      {
        id: 'ent-noah',
        code: 'ENT-SE-004',
        legalName: 'Noah Real Estate PLC',
        displayName: 'Noah Real Estate',
        type: 'single_enterprise',
        headOfficeName: 'Noah Real Estate Head Office',
        ind: 'ind-real',
        sub: 'ind-real-sub-1',
        cat: 'Real Estate Development',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Bole Medhanialem, Addis Ababa',
        website: 'https://noahrealestate.demo.enterprise.local',
        email: 'properties@noahrealestate.demo.enterprise.local',
        phone: '+251 11 662 4500',
        desc: 'Residential and mixed-use urban property developer with regional sales galleries and viewing centers.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 5,
        planId: 'plan-growth',
        subStatus: 'active',
        createdDaysAgo: 105,
      },
      {
        id: 'ent-ethiotelecom',
        code: 'ENT-SE-005',
        legalName: 'Ethio Broadband & Telecom Services',
        displayName: 'Ethio Telecom Enterprise',
        type: 'single_enterprise',
        headOfficeName: 'Ethio Telecom Head Office',
        ind: 'ind-tel',
        sub: 'ind-tel-sub-1',
        cat: 'Telecommunications',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Churchill Avenue, Addis Ababa',
        website: 'https://ethiotelecom.demo.enterprise.local',
        email: 'enterprise@ethiotelecom.demo.enterprise.local',
        phone: '+251 11 551 5700',
        desc: 'National connectivity operator managing regional customer centers, enterprise service catalogs, and coverage zones.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 10,
        planId: 'plan-scale',
        subStatus: 'active',
        createdDaysAgo: 98,
      },
      {
        id: 'ent-stgabriel',
        code: 'ENT-SE-006',
        legalName: 'St. Gabriel Medical Center PLC',
        displayName: 'St. Gabriel General Hospital',
        type: 'single_enterprise',
        headOfficeName: 'St. Gabriel Head Office',
        ind: 'ind-health',
        sub: 'ind-health-sub-1',
        cat: 'Hospitals',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: '22 Mazoria, Bole, Addis Ababa',
        website: 'https://stgabriel.demo.enterprise.local',
        email: 'operations@stgabriel.demo.enterprise.local',
        phone: '+251 11 661 3622',
        desc: 'Multi-specialty hospital and outpatient diagnostic center.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 4,
        planId: 'plan-growth',
        subStatus: 'active',
        createdDaysAgo: 89,
      },
      {
        id: 'ent-shoa',
        code: 'ENT-SE-007',
        legalName: 'Shoa Supermarket Chain PLC',
        displayName: 'Shoa Shopping Center',
        type: 'single_enterprise',
        headOfficeName: 'Shoa Retail Head Office',
        ind: 'ind-retail',
        sub: 'ind-retail-sub-1',
        cat: 'Supermarkets',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Megenagna Square, Addis Ababa',
        website: 'https://shoa.demo.enterprise.local',
        email: 'retail@shoa.demo.enterprise.local',
        phone: '+251 11 667 1212',
        desc: 'Urban grocery and consumer retail supermarket network approaching branch capacity.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 5,
        planId: 'plan-growth',
        subStatus: 'past_due',
        createdDaysAgo: 84,
      },
      {
        id: 'ent-aci',
        code: 'ENT-SE-008',
        legalName: 'Addis Continental Institute of Public Health',
        displayName: 'Addis Continental Institute',
        type: 'single_enterprise',
        headOfficeName: 'ACI Head Office',
        ind: 'ind-edu',
        sub: 'ind-edu-sub-2',
        cat: 'Universities',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Ayat Zone 8, Yeka, Addis Ababa',
        website: 'https://aci.demo.enterprise.local',
        email: 'registrar@aci.demo.enterprise.local',
        phone: '+251 11 639 0039',
        desc: 'Postgraduate research institution and public health training campus.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 4,
        planId: 'plan-growth',
        subStatus: 'active',
        createdDaysAgo: 76,
      },
      {
        id: 'ent-bluenile',
        code: 'ENT-SE-009',
        legalName: 'Blue Nile Freight & Logistics PLC',
        displayName: 'Blue Nile Logistics',
        type: 'single_enterprise',
        headOfficeName: 'Blue Nile Logistics Head Office',
        ind: 'ind-trans',
        sub: 'ind-trans-sub-2',
        cat: 'Logistics',
        country: 'Ethiopia',
        city: 'Modjo',
        address: 'Modjo Dry Port Corridor, Oromia',
        website: 'https://bluenilelogistics.demo.enterprise.local',
        email: 'dispatch@bluenilelogistics.demo.enterprise.local',
        phone: '+251 22 116 4100',
        desc: 'Intermodal freight forwarding, dry port warehousing, and regional fleet operations.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 6,
        planId: 'plan-scale',
        subStatus: 'active',
        createdDaysAgo: 68,
      },
      {
        id: 'ent-zemen',
        code: 'ENT-SE-010',
        legalName: 'Zemen Corporate Advisory LLP',
        displayName: 'Zemen Advisory Partners',
        type: 'single_enterprise',
        headOfficeName: 'Zemen Advisory Head Office',
        ind: 'ind-prof',
        sub: 'ind-prof-sub-1',
        cat: 'Consulting',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Kazanchis Business District, Addis Ababa',
        website: 'https://zemenadvisory.demo.enterprise.local',
        email: 'partners@zemenadvisory.demo.enterprise.local',
        phone: '+251 11 558 2200',
        desc: 'Strategy, tax structuring, and corporate governance advisory firm.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 3,
        planId: 'plan-growth',
        subStatus: 'active',
        createdDaysAgo: 54,
      },
      {
        id: 'ent-oromia',
        code: 'ENT-SE-011',
        legalName: 'Oromia Specialty Coffee Growers Union',
        displayName: 'Oromia Coffee Growers',
        type: 'single_enterprise',
        headOfficeName: 'Oromia Coffee Head Office',
        ind: 'ind-fb',
        sub: 'ind-fb-sub-3',
        cat: 'Distribution',
        country: 'Ethiopia',
        city: 'Addis Ababa',
        address: 'Akaki Kaliti Export Hub, Addis Ababa',
        website: 'https://oromiacoffee.demo.enterprise.local',
        email: 'exports@oromiacoffee.demo.enterprise.local',
        phone: '+251 11 445 0900',
        desc: 'Single-origin green coffee grading, cupping labs, and international export logistics.',
        status: 'active',
        suspReason: null,
        maxBrands: 1,
        maxBranches: 5,
        planId: 'plan-growth',
        subStatus: 'active',
        createdDaysAgo: 45,
      },
      {
        id: 'ent-riftmotors',
        code: 'ENT-SE-012',
        legalName: 'Rift Valley Automotive Assembly PLC',
        displayName: 'Rift Valley Motors',
        type: 'single_enterprise',
        headOfficeName: 'Rift Valley Motors Head Office',
        ind: 'ind-mfg',
        sub: 'ind-mfg-sub-2',
        cat: 'Automotive',
        country: 'Ethiopia',
        city: 'Dukem',
        address: 'Eastern Industrial Park, Dukem',
        website: 'https://riftmotors.demo.enterprise.local',
        email: 'compliance@riftmotors.demo.enterprise.local',
        phone: '+251 11 432 7700',
        desc: 'Commercial vehicle assembly and regional service centers.',
        status: 'suspended',
        suspReason: 'Voluntary compliance hold pending ownership registry audit.',
        maxBrands: 1,
        maxBranches: 4,
        planId: 'plan-growth',
        subStatus: 'suspended',
        createdDaysAgo: 62,
      },
    ];

    const insertEnt = db.prepare(
      `INSERT INTO enterprises (
        id, code, legal_name, display_name, type, legal_entity_type, logo_url, social_links_json, head_office_name,
        primary_industry_id, subcategory_id, primary_category,
        country, city, address, website, contact_email, contact_phone,
        description, status, suspension_reason, max_brands, max_branches, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertSubRec = db.prepare(
      `INSERT INTO subscriptions (
        id, enterprise_id, plan_id, billing_cycle, status, start_date, renewal_date,
        max_brands_entitlement, max_branches_entitlement, included_modules_json, amount_usd, last_invoice_number
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const planMeta: Record<string, { mb: number; mbr: number; amt: number; mods: string[] }> = {
      'plan-growth': {
        mb: 2,
        mbr: 5,
        amt: 8900,
        mods: ['Brand Profile', 'Branch Directory', 'Documents', 'Standard Analytics'],
      },
      'plan-scale': {
        mb: 3,
        mbr: 15,
        amt: 18500,
        mods: ['Brand Profile', 'Branch Operations', 'HQ Governance', 'Hospitality & Bookings', 'Document Center', 'Executive Exports'],
      },
      'plan-sovereign': {
        mb: 12,
        mbr: 40,
        amt: 39000,
        mods: ['Multi-Brand Governance', 'Owned & Linked Listings', 'Fine Dining & Spa Modules', 'Custom RBAC', 'Document Vault', 'Priority Audit Exports'],
      },
    };

    enterprisesSeed.forEach((e, idx) => {
      const derivedEntityType =
        e.type === 'holding_group'
          ? 'Holding Group'
          : e.legalName.includes('S.C.') || e.legalName.includes('Share Company')
          ? 'Share Company (S.C.)'
          : 'Private Limited Company (PLC)';
      insertEnt.run(
        e.id,
        e.code,
        e.legalName,
        e.displayName,
        e.type,
        derivedEntityType,
        null,
        '{}',
        e.headOfficeName,
        e.ind,
        e.sub,
        e.cat,
        e.country,
        e.city,
        e.address,
        e.website,
        e.email,
        e.phone,
        e.desc,
        e.status,
        e.suspReason,
        e.maxBrands,
        e.maxBranches,
        daysAgo(e.createdDaysAgo),
        daysAgo(Math.max(1, Math.floor(e.createdDaysAgo / 8)))
      );
      const pm = planMeta[e.planId];
      insertSubRec.run(
        `sub-${e.id}`,
        e.id,
        e.planId,
        'annual',
        e.subStatus,
        daysAgo(e.createdDaysAgo),
        e.subStatus === 'expiring' ? daysFromNow(14) : daysFromNow(220),
        pm.mb,
        pm.mbr,
        JSON.stringify(pm.mods),
        pm.amt,
        `INV-2026-${String(1001 + idx).padStart(4, '0')}`
      );
    });

    // 5. Users (5 core demo accounts + supporting staff + 8 pending invitations)
    const insertUser = db.prepare(
      `INSERT INTO users (
        id, email, full_name, phone, job_title, password_hash,
        account_status, invitation_status, mfa_enabled, theme_preference, last_active_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'light', ?, ?)`
    );
    const insertAssign = db.prepare(
      `INSERT INTO role_assignments (
        id, user_id, role, scope_type, scope_id, scope_name,
        enterprise_id, brand_id, listing_id, branch_id, permissions_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    );
    const insertTut = db.prepare(
      'INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, ?, 0, ?)'
    );

    // Core 5 Demo Users
    const coreUsers = [
      {
        id: 'usr-super',
        email: 'superadmin@demo.enterprise.local',
        name: 'Elena Tesfaye',
        phone: '+251 11 550 1001',
        title: 'Platform Governance Director',
        mfa: 1,
        lastActive: daysAgo(0),
        created: daysAgo(180),
      },
      {
        id: 'usr-midroc',
        email: 'midroc.admin@demo.enterprise.local',
        name: 'Dawit Bekele',
        phone: '+251 11 551 2040',
        title: 'MIDROC Head Office Administrator',
        mfa: 1,
        lastActive: daysAgo(0),
        created: daysAgo(140),
      },
      {
        id: 'usr-sheraton',
        email: 'sheraton.admin@demo.enterprise.local',
        name: 'Hanna Girma',
        phone: '+251 11 517 1717',
        title: 'Sheraton Brand Administrator',
        mfa: 1,
        lastActive: daysAgo(0),
        created: daysAgo(125),
      },
      {
        id: 'usr-haile',
        email: 'haile.admin@demo.enterprise.local',
        name: 'Solomon Tadesse',
        phone: '+251 46 220 9104',
        title: 'Haile Resort Head Office Administrator',
        mfa: 1,
        lastActive: daysAgo(0),
        created: daysAgo(132),
      },
      {
        id: 'usr-stagioni',
        email: 'stagioni.manager@demo.enterprise.local',
        name: 'Marco Bellini',
        phone: '+251 11 517 4411',
        title: 'Stagioni Restaurant Manager',
        mfa: 0,
        lastActive: daysAgo(0),
        created: daysAgo(90),
      },
      // Additional active administrators for realistic multi-user tables
      {
        id: 'usr-aquaspa',
        email: 'aquaspa.manager@demo.enterprise.local',
        name: 'Selamawit Kebede',
        phone: '+251 11 517 2210',
        title: 'Aqua Spa Operations Manager',
        mfa: 1,
        lastActive: daysAgo(1),
        created: daysAgo(110),
      },
      {
        id: 'usr-club',
        email: 'club.manager@demo.enterprise.local',
        name: 'Yonas Alemu',
        phone: '+251 11 517 2288',
        title: 'Club & Leisure Manager',
        mfa: 0,
        lastActive: daysAgo(2),
        created: daysAgo(108),
      },
      {
        id: 'usr-haile-hawassa',
        email: 'hawassa.gm@demo.enterprise.local',
        name: 'Bereket Wolde',
        phone: '+251 46 220 9201',
        title: 'Hawassa HQ General Manager',
        mfa: 1,
        lastActive: daysAgo(1),
        created: daysAgo(120),
      },
      {
        id: 'usr-haile-addis',
        email: 'addis.gm@demo.enterprise.local',
        name: 'Mekdes Assefa',
        phone: '+251 11 667 8001',
        title: 'Addis Branch General Manager',
        mfa: 1,
        lastActive: daysAgo(1),
        created: daysAgo(115),
      },
      {
        id: 'usr-haile-ziway',
        email: 'ziway.gm@demo.enterprise.local',
        name: 'Girma Desta',
        phone: '+251 46 441 2100',
        title: 'Ziway Branch Manager',
        mfa: 0,
        lastActive: daysAgo(3),
        created: daysAgo(102),
      },
      {
        id: 'usr-haile-arbaminch',
        email: 'arbaminch.gm@demo.enterprise.local',
        name: 'Tigist Hailu',
        phone: '+251 46 881 4200',
        title: 'Arba Minch Branch Manager',
        mfa: 1,
        lastActive: daysAgo(2),
        created: daysAgo(98),
      },
      {
        id: 'usr-awash-ho',
        email: 'awash.admin@demo.enterprise.local',
        name: 'Abebe Tsegaye',
        phone: '+251 11 557 0120',
        title: 'Awash Capital Head Office Admin',
        mfa: 1,
        lastActive: daysAgo(2),
        created: daysAgo(124),
      },
    ];

    for (const u of coreUsers) {
      insertUser.run(
        u.id,
        u.email,
        u.name,
        u.phone,
        u.title,
        demoPasswordHash,
        'active',
        'activated',
        u.mfa,
        u.lastActive,
        u.created
      );
      // Mark tutorial not completed on initial seed? Actually mark completed=1 so no arrival popup blocks the UI (per frontend-design §1.I "No Arrival Popups"), and users can launch it anytime from Help or the header prompt!
      insertTut.run(u.id, 1, daysAgo(10));
    }

    // 8 Pending Invitations (matching Section 25 Super Admin count = 8, including 1 for MIDROC, 1 for Haile Resort)
    const pendingInvites = [
      {
        id: 'usr-inv-1',
        email: 'moha.brand@demo.enterprise.local',
        name: 'Tewodros Mulugeta',
        phone: '+251 11 661 8810',
        title: 'MOHA Brand Administrator',
        role: 'brand_admin',
        scopeType: 'brand',
        scopeId: 'brand-moha',
        scopeName: 'MOHA',
        entId: 'ent-midroc',
        brandId: 'brand-moha',
        listId: null,
        branchId: null,
        days: 2,
      },
      {
        id: 'usr-inv-2',
        email: 'haile.finance@demo.enterprise.local',
        name: 'Rahel Negash',
        phone: '+251 46 220 9311',
        title: 'Haile Resort Regional Operations Admin',
        role: 'branch_manager',
        scopeType: 'branch',
        scopeId: 'br-haile-addis',
        scopeName: 'Haile Resort Addis',
        entId: 'ent-haile',
        brandId: 'brand-haile',
        listId: null,
        branchId: 'br-haile-addis',
        days: 1,
      },
      {
        id: 'usr-inv-3',
        email: 'awash.ins@demo.enterprise.local',
        name: 'Samuel Kebede',
        phone: '+251 11 557 0440',
        title: 'Awash Insurance Brand Admin',
        role: 'brand_admin',
        scopeType: 'brand',
        scopeId: 'brand-awash-ins',
        scopeName: 'Awash Insurance',
        entId: 'ent-awash',
        brandId: 'brand-awash-ins',
        listId: null,
        branchId: null,
        days: 3,
      },
      {
        id: 'usr-inv-4',
        email: 'horizon.cloud@demo.enterprise.local',
        name: 'Nahom Fikru',
        phone: '+251 11 667 4490',
        title: 'Horizon Cloud Brand Admin',
        role: 'brand_admin',
        scopeType: 'brand',
        scopeId: 'brand-horizon-cloud',
        scopeName: 'Horizon Cloud',
        entId: 'ent-horizon',
        brandId: 'brand-horizon-cloud',
        listId: null,
        branchId: null,
        days: 4,
      },
      {
        id: 'usr-inv-5',
        email: 'kuriftu.ho@demo.enterprise.local',
        name: 'Liya Teshome',
        phone: '+251 11 433 8899',
        title: 'Kuriftu Head Office Admin',
        role: 'enterprise_head_office_admin',
        scopeType: 'enterprise',
        scopeId: 'ent-kuriftu',
        scopeName: 'Kuriftu Head Office',
        entId: 'ent-kuriftu',
        brandId: null,
        listId: null,
        branchId: null,
        days: 5,
      },
      {
        id: 'usr-inv-6',
        email: 'dashen.dir@demo.enterprise.local',
        name: 'Fasil Demissie',
        phone: '+251 11 518 0399',
        title: 'Dashen Directory Admin',
        role: 'enterprise_head_office_admin',
        scopeType: 'enterprise',
        scopeId: 'ent-dashen',
        scopeName: 'Dashen Bank Head Office',
        entId: 'ent-dashen',
        brandId: null,
        listId: null,
        branchId: null,
        days: 2,
      },
      {
        id: 'usr-inv-7',
        email: 'shoa.ops@demo.enterprise.local',
        name: 'Bethelhem Worku',
        phone: '+251 11 667 1299',
        title: 'Shoa Retail Admin',
        role: 'enterprise_head_office_admin',
        scopeType: 'enterprise',
        scopeId: 'ent-shoa',
        scopeName: 'Shoa Retail Head Office',
        entId: 'ent-shoa',
        brandId: null,
        listId: null,
        branchId: null,
        days: 6,
      },
      {
        id: 'usr-inv-8',
        email: 'sheraton.concierge@demo.enterprise.local',
        name: 'Eyasu Mengistu',
        phone: '+251 11 517 2901',
        title: 'Sheraton Events Listing Manager',
        role: 'listing_manager',
        scopeType: 'listing',
        scopeId: 'list-club',
        scopeName: 'Club',
        entId: 'ent-midroc',
        brandId: 'brand-sheraton',
        listId: 'list-club',
        branchId: null,
        days: 1,
      },
    ];

    const insertTempCred = db.prepare(
      `INSERT INTO temporary_credentials (id, user_id, credential_hash, expires_at, created_by, created_at)
       VALUES (?, ?, ?, ?, 'usr-super', ?)`
    );

    // 6. Brands (25 primary brands across the 16 enterprises)
    const insertBrand = db.prepare(
      `INSERT INTO brands (
        id, enterprise_id, name, category, industry_id, description, website,
        contact_email, contact_phone, cover_image, status, assigned_admin_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const brandsSeed = [
      // MIDROC (3 brands, 2 flagship highlighted: Sheraton & MOHA, plus MIDROC Gold/Mining or Horizon? Keep MIDROC strictly Sheraton + MOHA so it matches spec 100%!)
      {
        id: 'brand-sheraton',
        entId: 'ent-midroc',
        name: 'Sheraton',
        cat: 'Luxury Hotels & Hospitality',
        ind: 'ind-hosp',
        desc: 'Luxury Collection flagship hotel in Addis Ababa featuring private villas, thermal pools, fine dining partners, and executive club venues.',
        web: 'https://sheraton.midroc.demo.enterprise.local',
        email: 'brand@sheraton.demo.enterprise.local',
        phone: '+251 11 517 1717',
        img: '/src/assets/images/sheraton_property_cover_1795975535964.jpg',
        status: 'active',
        adminId: 'usr-sheraton',
        days: 140,
      },
      {
        id: 'brand-moha',
        entId: 'ent-midroc',
        name: 'MOHA',
        cat: 'Beverage Production & Bottling',
        ind: 'ind-fb',
        desc: 'Soft drinks bottling and regional beverage distribution network across Ethiopia. Currently completing initial brand configuration.',
        web: 'https://moha.midroc.demo.enterprise.local',
        email: 'brand@moha.demo.enterprise.local',
        phone: '+251 11 661 4655',
        img: null,
        status: 'draft',
        adminId: null,
        days: 138,
      },
      // Awash Capital Group (4 brands)
      {
        id: 'brand-awash-bank',
        entId: 'ent-awash',
        name: 'Awash Bank',
        cat: 'Commercial Banking',
        ind: 'ind-fin',
        desc: 'Retail and corporate banking brand with nationwide branch directory.',
        web: 'https://awashbank.demo.enterprise.local',
        email: 'info@awashbank.demo.enterprise.local',
        phone: '+251 11 557 0101',
        img: null,
        status: 'active',
        adminId: 'usr-awash-ho',
        days: 126,
      },
      {
        id: 'brand-awash-ins',
        entId: 'ent-awash',
        name: 'Awash Insurance',
        cat: 'Insurance',
        ind: 'ind-fin',
        desc: 'Commercial property, marine, and life underwriting services.',
        web: 'https://awashins.demo.enterprise.local',
        email: 'claims@awashins.demo.enterprise.local',
        phone: '+251 11 557 0202',
        img: null,
        status: 'active',
        adminId: null,
        days: 125,
      },
      {
        id: 'brand-awash-micro',
        entId: 'ent-awash',
        name: 'Awash Microfinance',
        cat: 'Microfinance',
        ind: 'ind-fin',
        desc: 'SME credit facilities and regional savings network.',
        web: 'https://awashmicro.demo.enterprise.local',
        email: 'sme@awashmicro.demo.enterprise.local',
        phone: '+251 11 557 0303',
        img: null,
        status: 'active',
        adminId: null,
        days: 120,
      },
      {
        id: 'brand-awash-cap',
        entId: 'ent-awash',
        name: 'Awash Capital Markets',
        cat: 'Investment and Capital Markets',
        ind: 'ind-fin',
        desc: 'Treasury advisory and capital issuance platform.',
        web: 'https://awashmarkets.demo.enterprise.local',
        email: 'markets@awashmarkets.demo.enterprise.local',
        phone: '+251 11 557 0404',
        img: null,
        status: 'draft',
        adminId: null,
        days: 40,
      },
      // EthioHorizon Holdings (4 brands — at max capacity 4/4!)
      {
        id: 'brand-horizon-fiber',
        entId: 'ent-horizon',
        name: 'Horizon Fiber',
        cat: 'Internet Service Providers',
        ind: 'ind-tel',
        desc: 'Dedicated fiber backbone for enterprise campuses.',
        web: 'https://fiber.ethiohorizon.demo.enterprise.local',
        email: 'noc@ethiohorizon.demo.enterprise.local',
        phone: '+251 11 667 4410',
        img: null,
        status: 'active',
        adminId: null,
        days: 95,
      },
      {
        id: 'brand-horizon-cloud',
        entId: 'ent-horizon',
        name: 'Horizon Cloud',
        cat: 'Software and IT',
        ind: 'ind-tel',
        desc: 'Sovereign data center and managed Kubernetes infrastructure.',
        web: 'https://cloud.ethiohorizon.demo.enterprise.local',
        email: 'cloud@ethiohorizon.demo.enterprise.local',
        phone: '+251 11 667 4420',
        img: null,
        status: 'active',
        adminId: null,
        days: 92,
      },
      {
        id: 'brand-horizon-pay',
        entId: 'ent-horizon',
        name: 'Horizon Digital Services',
        cat: 'Digital Services',
        ind: 'ind-tel',
        desc: 'Enterprise API gateway and digital identity verification.',
        web: 'https://digital.ethiohorizon.demo.enterprise.local',
        email: 'api@ethiohorizon.demo.enterprise.local',
        phone: '+251 11 667 4430',
        img: null,
        status: 'active',
        adminId: null,
        days: 88,
      },
      {
        id: 'brand-horizon-iot',
        entId: 'ent-horizon',
        name: 'Horizon Fleet IoT',
        cat: 'Software and IT',
        ind: 'ind-tel',
        desc: 'Connected industrial telemetry and cold-chain sensors.',
        web: 'https://iot.ethiohorizon.demo.enterprise.local',
        email: 'iot@ethiohorizon.demo.enterprise.local',
        phone: '+251 11 667 4440',
        img: null,
        status: 'active',
        adminId: null,
        days: 60,
      },
      // Abyssinia Industrial Group (3 brands)
      {
        id: 'brand-abyssinia-steel',
        entId: 'ent-abyssinia',
        name: 'Abyssinia Steel',
        cat: 'Industrial Manufacturing',
        ind: 'ind-mfg',
        desc: 'Structural reinforcement steel production.',
        web: 'https://steel.abyssiniaind.demo.enterprise.local',
        email: 'steel@abyssiniaind.demo.enterprise.local',
        phone: '+251 22 111 8910',
        img: null,
        status: 'active',
        adminId: null,
        days: 110,
      },
      {
        id: 'brand-rift-cement',
        entId: 'ent-abyssinia',
        name: 'Rift Valley Cement',
        cat: 'Industrial Processing',
        ind: 'ind-mfg',
        desc: 'Portland cement manufacturing facilities.',
        web: 'https://cement.abyssiniaind.demo.enterprise.local',
        email: 'cement@abyssiniaind.demo.enterprise.local',
        phone: '+251 22 111 8920',
        img: null,
        status: 'active',
        adminId: null,
        days: 108,
      },
      {
        id: 'brand-adama-textiles',
        entId: 'ent-abyssinia',
        name: 'Adama Industrial Textiles',
        cat: 'Textile and Apparel',
        ind: 'ind-mfg',
        desc: 'Export cotton spinning and technical fabrics.',
        web: 'https://textiles.abyssiniaind.demo.enterprise.local',
        email: 'textiles@abyssiniaind.demo.enterprise.local',
        phone: '+251 22 111 8930',
        img: null,
        status: 'draft',
        adminId: null,
        days: 70,
      },
      // 12 Single Enterprises (1 primary brand each -> 13 + 12 = 25 total primary brands!)
      {
        id: 'brand-haile',
        entId: 'ent-haile',
        name: 'Haile Resort',
        cat: 'Hotels and Resorts',
        ind: 'ind-hosp',
        desc: 'Signature Ethiopian lakefront and urban resort brand managed from Hawassa Headquarters with nationwide resort branches.',
        web: 'https://haileresort.demo.enterprise.local',
        email: 'reservations@haileresort.demo.enterprise.local',
        phone: '+251 46 220 9000',
        img: '/src/assets/images/haile_resort_lakefront_1795975536579.jpg',
        status: 'active',
        adminId: 'usr-haile',
        days: 135,
      },
      {
        id: 'brand-kuriftu',
        entId: 'ent-kuriftu',
        name: 'Kuriftu Resorts & Spa',
        cat: 'Hotels and Resorts',
        ind: 'ind-hosp',
        desc: 'Crater lake resorts, waterparks, and wellness lodges.',
        web: 'https://kuriftu.demo.enterprise.local',
        email: 'stay@kuriftu.demo.enterprise.local',
        phone: '+251 11 433 8822',
        img: null,
        status: 'active',
        adminId: null,
        days: 120,
      },
      {
        id: 'brand-dashen',
        entId: 'ent-dashen',
        name: 'Dashen Bank',
        cat: 'Commercial Banking',
        ind: 'ind-fin',
        desc: 'Commercial banking branch directory and service network.',
        web: 'https://dashen.demo.enterprise.local',
        email: 'contact@dashen.demo.enterprise.local',
        phone: '+251 11 518 0300',
        img: null,
        status: 'active',
        adminId: null,
        days: 118,
      },
      {
        id: 'brand-noah',
        entId: 'ent-noah',
        name: 'Noah Real Estate',
        cat: 'Real Estate Development',
        ind: 'ind-real',
        desc: 'Urban apartments, villas, and commercial tower developments.',
        web: 'https://noahrealestate.demo.enterprise.local',
        email: 'sales@noahrealestate.demo.enterprise.local',
        phone: '+251 11 662 4500',
        img: null,
        status: 'active',
        adminId: null,
        days: 105,
      },
      {
        id: 'brand-ethiotelecom',
        entId: 'ent-ethiotelecom',
        name: 'Ethio Telecom Enterprise',
        cat: 'Telecommunications',
        ind: 'ind-tel',
        desc: 'National telecom service centers and enterprise packages.',
        web: 'https://ethiotelecom.demo.enterprise.local',
        email: 'care@ethiotelecom.demo.enterprise.local',
        phone: '+251 11 551 5700',
        img: null,
        status: 'active',
        adminId: null,
        days: 98,
      },
      {
        id: 'brand-stgabriel',
        entId: 'ent-stgabriel',
        name: 'St. Gabriel General Hospital',
        cat: 'Hospitals',
        ind: 'ind-health',
        desc: 'Acute care, surgery, and diagnostic imaging facilities.',
        web: 'https://stgabriel.demo.enterprise.local',
        email: 'care@stgabriel.demo.enterprise.local',
        phone: '+251 11 661 3622',
        img: null,
        status: 'active',
        adminId: null,
        days: 89,
      },
      {
        id: 'brand-shoa',
        entId: 'ent-shoa',
        name: 'Shoa Shopping Center',
        cat: 'Supermarkets',
        ind: 'ind-retail',
        desc: 'Modern supermarket and retail anchor locations.',
        web: 'https://shoa.demo.enterprise.local',
        email: 'stores@shoa.demo.enterprise.local',
        phone: '+251 11 667 1212',
        img: null,
        status: 'active',
        adminId: null,
        days: 84,
      },
      {
        id: 'brand-aci',
        entId: 'ent-aci',
        name: 'Addis Continental Institute',
        cat: 'Universities',
        ind: 'ind-edu',
        desc: 'Graduate programs and public health research laboratories.',
        web: 'https://aci.demo.enterprise.local',
        email: 'admissions@aci.demo.enterprise.local',
        phone: '+251 11 639 0039',
        img: null,
        status: 'active',
        adminId: null,
        days: 76,
      },
      {
        id: 'brand-bluenile',
        entId: 'ent-bluenile',
        name: 'Blue Nile Logistics',
        cat: 'Logistics',
        ind: 'ind-trans',
        desc: 'Customs brokerage, bonded warehouses, and corridor transport.',
        web: 'https://bluenilelogistics.demo.enterprise.local',
        email: 'ops@bluenilelogistics.demo.enterprise.local',
        phone: '+251 22 116 4100',
        img: null,
        status: 'active',
        adminId: null,
        days: 68,
      },
      {
        id: 'brand-zemen',
        entId: 'ent-zemen',
        name: 'Zemen Advisory Partners',
        cat: 'Consulting',
        ind: 'ind-prof',
        desc: 'Corporate governance, transaction advisory, and risk audits.',
        web: 'https://zemenadvisory.demo.enterprise.local',
        email: 'advisory@zemenadvisory.demo.enterprise.local',
        phone: '+251 11 558 2200',
        img: null,
        status: 'active',
        adminId: null,
        days: 54,
      },
      {
        id: 'brand-oromia',
        entId: 'ent-oromia',
        name: 'Oromia Coffee Growers',
        cat: 'Distribution',
        ind: 'ind-fb',
        desc: 'Traceable specialty Ethiopian coffee cooperatives and export lots.',
        web: 'https://oromiacoffee.demo.enterprise.local',
        email: 'trade@oromiacoffee.demo.enterprise.local',
        phone: '+251 11 445 0900',
        img: null,
        status: 'active',
        adminId: null,
        days: 45,
      },
      {
        id: 'brand-riftmotors',
        entId: 'ent-riftmotors',
        name: 'Rift Valley Motors',
        cat: 'Automotive',
        ind: 'ind-mfg',
        desc: 'Light commercial vehicle assembly and parts distribution.',
        web: 'https://riftmotors.demo.enterprise.local',
        email: 'service@riftmotors.demo.enterprise.local',
        phone: '+251 11 432 7700',
        img: null,
        status: 'active',
        adminId: null,
        days: 62,
      },
    ];

    for (const b of brandsSeed) {
      insertBrand.run(
        b.id,
        b.entId,
        b.name,
        b.cat,
        b.ind,
        b.desc,
        b.web,
        b.email,
        b.phone,
        b.img,
        b.status,
        b.adminId,
        daysAgo(b.days),
        daysAgo(Math.max(1, Math.floor(b.days / 10)))
      );
    }

    // 7. Listings (35 listings total, including Sheraton's Aqua Spa, Club, and independent Stagioni)
    const insertListing = db.prepare(
      `INSERT INTO listings (
        id, brand_id, enterprise_id, owner_type, independent_owner_name,
        name, category, description, location, contact_email, contact_phone,
        cover_image, status, enabled_modules_json, manager_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const listingsSeed: Array<{
      id: string;
      brandId: string | null;
      entId: string | null;
      ownerType: 'owned' | 'independent';
      indOwner: string | null;
      name: string;
      cat: string;
      desc: string;
      loc: string;
      email: string;
      phone: string;
      img: string | null;
      status: string;
      mods: string[];
      mgrId: string | null;
      days: number;
    }> = [
      // Sheraton Owned Listings
      {
        id: 'list-aquaspa',
        brandId: 'brand-sheraton',
        entId: 'ent-midroc',
        ownerType: 'owned',
        indOwner: null,
        name: 'Aqua Spa',
        cat: 'Spas',
        desc: 'Thermal hydrotherapy sanctuary, holistic body treatments, cedar saunas, and private wellness suites within Sheraton Addis.',
        loc: 'Sheraton Pavilion East, Addis Ababa',
        email: 'aquaspa@sheraton.demo.enterprise.local',
        phone: '+251 11 517 2210',
        img: '/src/assets/images/aqua_spa_sanctuary_1795975538230.jpg',
        status: 'active',
        mods: ['Treatments', 'Appointments', 'Therapists', 'Availability'],
        mgrId: 'usr-aquaspa',
        days: 112,
      },
      {
        id: 'list-club',
        brandId: 'brand-sheraton',
        entId: 'ent-midroc',
        ownerType: 'owned',
        indOwner: null,
        name: 'Club',
        cat: 'Clubs and Leisure',
        desc: 'Private members lounge, curated live jazz evenings, cigar terrace, and diplomatic reception spaces.',
        loc: 'Sheraton Lower Terrace, Addis Ababa',
        email: 'club@sheraton.demo.enterprise.local',
        phone: '+251 11 517 2288',
        img: null,
        status: 'active',
        mods: ['Events', 'Memberships', 'Reservations', 'Capacity'],
        mgrId: 'usr-club',
        days: 108,
      },
      // Stagioni Restaurant (INDEPENDENTLY OWNED, linked to Sheraton)
      {
        id: 'list-stagioni',
        brandId: null,
        entId: null,
        ownerType: 'independent',
        indOwner: 'Stagioni Culinary Group Ltd',
        name: 'Stagioni',
        cat: 'Fine Dining and Restaurants',
        desc: 'Contemporary Italian fine dining house celebrating seasonal handmade pasta, wood-fired coastal dishes, and cellar-aged Piedmont vintages.',
        loc: 'Sheraton Gardens North Entrance, Addis Ababa',
        email: 'reservations@stagioni.demo.enterprise.local',
        phone: '+251 11 517 4411',
        img: '/src/assets/images/stagioni_dining_room_1795975537681.jpg',
        status: 'active',
        mods: ['Menus', 'Reservations', 'Tables', 'Operating Hours', 'Availability'],
        mgrId: 'usr-stagioni',
        days: 92,
      },
      // Independent business requesting linking to Sheraton
      {
        id: 'list-caffeverde',
        brandId: null,
        entId: null,
        ownerType: 'independent',
        indOwner: 'Verde Specialty Roasters PLC',
        name: 'Caffè Verde Addis',
        cat: 'Fine Dining and Restaurants',
        desc: 'Artisanal single-estate coffee roastery and pastry salon requesting a curated guest-directory link with Sheraton.',
        loc: 'Taitu Street Promenade, Addis Ababa',
        email: 'hello@caffeverde.demo.enterprise.local',
        phone: '+251 11 517 8890',
        img: null,
        status: 'active',
        mods: ['Menus', 'Operating Hours'],
        mgrId: null,
        days: 18,
      },
      // Independent business requesting linking to MOHA
      {
        id: 'list-riftbottling',
        brandId: null,
        entId: null,
        ownerType: 'independent',
        indOwner: 'Rift Cold-Chain Logistics PLC',
        name: 'Rift Beverage Distributors',
        cat: 'Logistics',
        desc: 'Regional refrigerated beverage distribution partner requesting authorized distributor linking with MOHA.',
        loc: 'Kality Distribution Park, Addis Ababa',
        email: 'ops@riftdistrib.demo.enterprise.local',
        phone: '+251 11 440 2910',
        img: null,
        status: 'active',
        mods: ['Distribution Directory'],
        mgrId: null,
        days: 12,
      },
      // Independent business requesting linking to Kuriftu
      {
        id: 'list-lakecruise',
        brandId: null,
        entId: null,
        ownerType: 'independent',
        indOwner: 'Bishoftu Lake Charters Ltd',
        name: 'Crater Lake Yachting',
        cat: 'Clubs and Leisure',
        desc: 'Private electric lake launches and sunset excursions requesting guest referral linking with Kuriftu Resorts.',
        loc: 'Lake Kuriftu Marina, Bishoftu',
        email: 'charters@craterlake.demo.enterprise.local',
        phone: '+251 11 433 7711',
        img: null,
        status: 'active',
        mods: ['Events', 'Reservations'],
        mgrId: null,
        days: 9,
      },
    ];

    // Add 29 more realistic owned listings across other brands to reach 35 total listings
    const extraListings: Array<[string, string, string, string, string, string[]]> = [
      ['brand-moha', 'ent-midroc', 'Teklehaimanot Bottling Plant', 'Food & Beverage', 'Addis Ababa', ['Production Directory']],
      ['brand-moha', 'ent-midroc', 'Nifas Silk Beverage Hub', 'Food & Beverage', 'Addis Ababa', ['Distribution Directory']],
      ['brand-haile', 'ent-haile', 'Lakeview Signature Dining', 'Fine Dining and Restaurants', 'Hawassa', ['Menus', 'Reservations', 'Operating Hours']],
      ['brand-haile', 'ent-haile', 'Haile Wellness & Thermal Spa', 'Spas', 'Hawassa', ['Treatments', 'Appointments']],
      ['brand-haile', 'ent-haile', 'Rift Convention Pavilion', 'Clubs and Leisure', 'Hawassa', ['Events', 'Capacity']],
      ['brand-haile', 'ent-haile', 'Addis Executive Suites', 'Hotels and Resorts', 'Addis Ababa', ['Rooms', 'Rates', 'Bookings']],
      ['brand-awash-bank', 'ent-awash', 'Awash Corporate Flagship Center', 'Banks', 'Addis Ababa', ['Branch Listings', 'Services', 'Operating Hours']],
      ['brand-awash-bank', 'ent-awash', 'Bole Diplomatic Banking Lounge', 'Banks', 'Addis Ababa', ['Branch Listings', 'Services']],
      ['brand-awash-bank', 'ent-awash', 'Awash ATM Corridor Network', 'Banks', 'Nationwide', ['ATM Directory']],
      ['brand-awash-ins', 'ent-awash', 'Awash Motor Claims Hub', 'Banks', 'Addis Ababa', ['Services', 'Operating Hours']],
      ['brand-awash-micro', 'ent-awash', 'Merkato SME Credit Office', 'Banks', 'Addis Ababa', ['Branch Listings', 'Services']],
      ['brand-horizon-fiber', 'ent-horizon', 'Addis Metro Fiber Ring', 'Telecoms', 'Addis Ababa', ['Service Catalog', 'Coverage']],
      ['brand-horizon-fiber', 'ent-horizon', 'Adama Industrial Fiber PoP', 'Telecoms', 'Adama', ['Service Catalog', 'Coverage']],
      ['brand-horizon-cloud', 'ent-horizon', 'Tier-III Sovereign Vault', 'Telecoms', 'Addis Ababa', ['Service Catalog', 'Packages']],
      ['brand-horizon-pay', 'ent-horizon', 'Merchant Settlement Gateway', 'Telecoms', 'Addis Ababa', ['Service Catalog', 'Support Channels']],
      ['brand-kuriftu', 'ent-kuriftu', 'Bishoftu Waterpark', 'Clubs and Leisure', 'Bishoftu', ['Events', 'Capacity']],
      ['brand-kuriftu', 'ent-kuriftu', 'Entoto Forest Lodge', 'Hotels and Resorts', 'Addis Ababa', ['Rooms', 'Bookings']],
      ['brand-kuriftu', 'ent-kuriftu', 'Kuriftu Heritage Spa', 'Spas', 'Bishoftu', ['Treatments', 'Appointments']],
      ['brand-dashen', 'ent-dashen', 'Lideta Main Banking Hall', 'Banks', 'Addis Ababa', ['Branch Listings', 'ATM Directory']],
      ['brand-dashen', 'ent-dashen', 'Bole International Airport Desk', 'Banks', 'Addis Ababa', ['Branch Listings', 'Operating Hours']],
      ['brand-noah', 'ent-noah', 'Noah Garden Residences', 'Real Estate', 'Addis Ababa', ['Property Listings', 'Viewing Appointments']],
      ['brand-noah', 'ent-noah', 'Noah Central Commercial Tower', 'Real Estate', 'Addis Ababa', ['Property Listings', 'Property Managers']],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Churchill Flagship Experience Center', 'Telecoms', 'Addis Ababa', ['Service Catalog', 'Branch Locations']],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Enterprise 5G Desk', 'Telecoms', 'Addis Ababa', ['Packages', 'Coverage']],
      ['brand-stgabriel', 'ent-stgabriel', 'Cardiac & Diagnostic Pavilion', 'Healthcare', 'Addis Ababa', ['Appointments', 'Operating Hours']],
      ['brand-shoa', 'ent-shoa', 'Megenagna Hypermarket', 'Retail & Commerce', 'Addis Ababa', ['Operating Hours']],
      ['brand-aci', 'ent-aci', 'Ayat Epidemiology Research Lab', 'Education', 'Addis Ababa', ['Operating Hours']],
      ['brand-bluenile', 'ent-bluenile', 'Modjo Bonded Warehouse A', 'Logistics', 'Modjo', ['Capacity', 'Operating Hours']],
      ['brand-oromia', 'ent-oromia', 'Yirgacheffe Cupping Studio', 'Food & Beverage', 'Addis Ababa', ['Appointments']],
    ];

    extraListings.forEach(([brandId, entId, name, cat, loc, mods], i) => {
      listingsSeed.push({
        id: `list-ext-${i + 1}`,
        brandId,
        entId,
        ownerType: 'owned',
        indOwner: null,
        name,
        cat,
        desc: `${name} operational listing managed under enterprise governance.`,
        loc: `${loc}, Ethiopia`,
        email: `listing${i + 1}@demo.enterprise.local`,
        phone: `+251 11 500 ${String(1000 + i * 17).slice(0, 4)}`,
        img: null,
        status: 'active',
        mods,
        mgrId: null,
        days: 80 - (i % 45),
      });
    });

    for (const l of listingsSeed) {
      insertListing.run(
        l.id,
        l.brandId,
        l.entId,
        l.ownerType,
        l.indOwner,
        l.name,
        l.cat,
        l.desc,
        l.loc,
        l.email,
        l.phone,
        l.img,
        l.status,
        JSON.stringify(l.mods),
        l.mgrId,
        daysAgo(l.days),
        daysAgo(Math.max(1, Math.floor(l.days / 12)))
      );
    }

    // 8. Listing Relationships & Linking Requests (Stagioni approved link + 3 pending linking requests)
    db.prepare(
      `INSERT INTO listing_relationships (
        id, listing_id, target_brand_id, target_enterprise_id,
        relationship_type, approved_permissions_json, status, approved_by_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?)`
    ).run(
      'rel-stagioni-sheraton',
      'list-stagioni',
      'brand-sheraton',
      'ent-midroc',
      'In-Residence Culinary Partner',
      JSON.stringify(['brand.directory_display', 'concierge.reservation_referral', 'guest.menu_preview']),
      'usr-midroc',
      daysAgo(82),
      daysAgo(82)
    );

    const insertLinkReq = db.prepare(
      `INSERT INTO linking_requests (
        id, listing_id, target_brand_id, target_enterprise_id,
        requested_relationship, requested_data_visibility_json, requested_permissions_json,
        status, decision_reason, decided_by_name, decided_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // Approved historical record for Stagioni
    insertLinkReq.run(
      'lreq-stagioni-hist',
      'list-stagioni',
      'brand-sheraton',
      'ent-midroc',
      'In-Residence Culinary Partner',
      JSON.stringify(['Published Menus', 'Operating Hours', 'Availability Summary']),
      JSON.stringify(['brand.directory_display', 'concierge.reservation_referral', 'guest.menu_preview']),
      'approved',
      'Verified independent culinary operator agreement with Sheraton Addis.',
      'Dawit Bekele',
      daysAgo(82),
      daysAgo(86),
      daysAgo(82)
    );

    // 3 Pending Linking Requests (matches Super Admin = 3, MIDROC/Sheraton has pending request)
    insertLinkReq.run(
      'lreq-pending-1',
      'list-caffeverde',
      'brand-sheraton',
      'ent-midroc',
      'Featured Hospitality Partner',
      JSON.stringify(['Published Café Menu', 'Operating Hours', 'Location & Contact']),
      JSON.stringify(['brand.directory_display', 'concierge.referral_link']),
      'pending',
      null,
      null,
      null,
      daysAgo(2),
      daysAgo(2)
    );
    insertLinkReq.run(
      'lreq-pending-2',
      'list-riftbottling',
      'brand-moha',
      'ent-midroc',
      'Authorized Regional Distributor',
      JSON.stringify(['Regional Depot Directory', 'Operating Hours']),
      JSON.stringify(['brand.directory_display', 'distribution.partner_listing']),
      'pending',
      null,
      null,
      null,
      daysAgo(4),
      daysAgo(4)
    );
    insertLinkReq.run(
      'lreq-pending-3',
      'list-lakecruise',
      'brand-kuriftu',
      'ent-kuriftu',
      'Excursion & Recreation Partner',
      JSON.stringify(['Schedule Availability', 'Pricing Summary']),
      JSON.stringify(['brand.directory_display', 'concierge.booking_referral']),
      'pending',
      null,
      null,
      null,
      daysAgo(1),
      daysAgo(1)
    );

    // 9. Branches (Haile Resort 4 branches + branches for other Single Enterprises)
    const insertBranch = db.prepare(
      `INSERT INTO branches (
        id, brand_id, enterprise_id, name, city, country, address,
        contact_email, contact_phone, is_headquarters, manager_id, status,
        room_count, occupancy_rate, monthly_revenue, enabled_services_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const haileBranches = [
      {
        id: 'br-haile-hawassa',
        name: 'Haile Resort Hawassa',
        city: 'Hawassa',
        addr: 'Lake Hawassa Shoreline Blvd, Hawassa',
        email: 'hawassa@haileresort.demo.enterprise.local',
        phone: '+251 46 220 9001',
        hq: 1,
        mgr: 'usr-haile-hawassa',
        rooms: 126,
        occ: 86,
        rev: 412000,
        services: ['Rooms & Suites', 'Lakefront Dining', 'Conference Halls', 'Wellness Spa', 'Water Sports'],
        days: 135,
      },
      {
        id: 'br-haile-addis',
        name: 'Haile Resort Addis',
        city: 'Addis Ababa',
        addr: 'Yeka Sub-City, Bole Road Extension, Addis Ababa',
        email: 'addis@haileresort.demo.enterprise.local',
        phone: '+251 11 667 8000',
        hq: 0,
        mgr: 'usr-haile-addis',
        rooms: 142,
        occ: 91,
        rev: 548000,
        services: ['Executive Rooms', 'Grand Ballroom', 'Skyline Restaurant', 'Fitness & Pool'],
        days: 122,
      },
      {
        id: 'br-haile-ziway',
        name: 'Haile Resort Ziway',
        city: 'Ziway',
        addr: 'Lake Ziway East Promenade, Batu',
        email: 'ziway@haileresort.demo.enterprise.local',
        phone: '+251 46 441 2100',
        hq: 0,
        mgr: 'usr-haile-ziway',
        rooms: 84,
        occ: 74,
        rev: 238000,
        services: ['Lakeside Cottages', 'Terrace Dining', 'Boat Excursions', 'Event Lawn'],
        days: 104,
      },
      {
        id: 'br-haile-arbaminch',
        name: 'Haile Resort Arba Minch',
        city: 'Arba Minch',
        addr: 'Nechisar Ridge Overlook, Arba Minch',
        email: 'arbaminch@haileresort.demo.enterprise.local',
        phone: '+251 46 881 4200',
        hq: 0,
        mgr: 'usr-haile-arbaminch',
        rooms: 105,
        occ: 81,
        rev: 326000,
        services: ['Panoramic Suites', 'Infinity Pool', 'Regional Safari Desk', 'Spa Pavilion'],
        days: 96,
      },
    ];

    for (const b of haileBranches) {
      insertBranch.run(
        b.id,
        'brand-haile',
        'ent-haile',
        b.name,
        b.city,
        'Ethiopia',
        b.addr,
        b.email,
        b.phone,
        b.hq,
        b.mgr,
        'active',
        b.rooms,
        b.occ,
        b.rev,
        JSON.stringify(b.services),
        daysAgo(b.days),
        daysAgo(2)
      );
    }

    // Additional branches for other single enterprises
    const otherBranches: Array<[string, string, string, string, number]> = [
      ['brand-kuriftu', 'ent-kuriftu', 'Kuriftu Bishoftu Flagship', 'Bishoftu', 1],
      ['brand-kuriftu', 'ent-kuriftu', 'Kuriftu Bahir Dar', 'Bahir Dar', 0],
      ['brand-kuriftu', 'ent-kuriftu', 'Kuriftu Entoto Park', 'Addis Ababa', 0],
      ['brand-dashen', 'ent-dashen', 'Dashen Lideta HQ Branch', 'Addis Ababa', 1],
      ['brand-dashen', 'ent-dashen', 'Dashen Bole Corporate', 'Addis Ababa', 0],
      ['brand-dashen', 'ent-dashen', 'Dashen Hawassa Main', 'Hawassa', 0],
      ['brand-dashen', 'ent-dashen', 'Dashen Dire Dawa Hub', 'Dire Dawa', 0],
      ['brand-noah', 'ent-noah', 'Noah Bole Flagship Gallery', 'Addis Ababa', 1],
      ['brand-noah', 'ent-noah', 'Noah Ayat Sales Office', 'Addis Ababa', 0],
      ['brand-noah', 'ent-noah', 'Noah CMC Showroom', 'Addis Ababa', 0],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Churchill Main HQ Center', 'Addis Ababa', 1],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Adama Regional Hub', 'Adama', 0],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Bahir Dar North Hub', 'Bahir Dar', 0],
      ['brand-ethiotelecom', 'ent-ethiotelecom', 'Hawassa South Hub', 'Hawassa', 0],
      ['brand-stgabriel', 'ent-stgabriel', 'St. Gabriel Main Hospital', 'Addis Ababa', 1],
      ['brand-stgabriel', 'ent-stgabriel', 'St. Gabriel CMC Clinic', 'Addis Ababa', 0],
      ['brand-shoa', 'ent-shoa', 'Shoa Megenagna HQ Store', 'Addis Ababa', 1],
      ['brand-shoa', 'ent-shoa', 'Shoa Bole Medhanialem', 'Addis Ababa', 0],
      ['brand-shoa', 'ent-shoa', 'Shoa Sarbet', 'Addis Ababa', 0],
      ['brand-shoa', 'ent-shoa', 'Shoa Summit', 'Addis Ababa', 0],
      ['brand-shoa', 'ent-shoa', 'Shoa Bisrate Gabriel', 'Addis Ababa', 0],
      ['brand-aci', 'ent-aci', 'ACI Ayat Main Campus', 'Addis Ababa', 1],
      ['brand-aci', 'ent-aci', 'ACI Harar Field Station', 'Harar', 0],
      ['brand-bluenile', 'ent-bluenile', 'Modjo Dry Port HQ', 'Modjo', 1],
      ['brand-bluenile', 'ent-bluenile', 'Djibouti Corridor Desk', 'Dire Dawa', 0],
      ['brand-bluenile', 'ent-bluenile', 'Kality Consolidation Hub', 'Addis Ababa', 0],
      ['brand-zemen', 'ent-zemen', 'Kazanchis Headquarters', 'Addis Ababa', 1],
      ['brand-oromia', 'ent-oromia', 'Akaki Export Mill HQ', 'Addis Ababa', 1],
      ['brand-oromia', 'ent-oromia', 'Jimma Washing Station', 'Jimma', 0],
      ['brand-riftmotors', 'ent-riftmotors', 'Dukem Assembly Plant HQ', 'Dukem', 1],
      ['brand-riftmotors', 'ent-riftmotors', 'Addis Service Depot', 'Addis Ababa', 0],
    ];
    otherBranches.forEach(([brandId, entId, name, city, hq], i) => {
      insertBranch.run(
        `br-ext-${i + 1}`,
        brandId,
        entId,
        name,
        city,
        'Ethiopia',
        `${city} Commercial District, Ethiopia`,
        `branch${i + 1}@demo.enterprise.local`,
        `+251 11 555 ${String(2000 + i * 29).slice(0, 4)}`,
        hq,
        null,
        'active',
        60 + (i % 5) * 15,
        72 + (i % 20),
        140000 + (i % 6) * 45000,
        JSON.stringify(['Primary Operations', 'Client Services']),
        daysAgo(90 - (i % 40)),
        daysAgo(4)
      );
    });

    // Role Assignments for Active Core Users (after enterprises, brands, listings, branches exist)
    insertAssign.run(
      'asg-super',
      'usr-super',
      'super_admin',
      'platform',
      null,
      'Meridian Platform',
      null,
      null,
      null,
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.super_admin),
      daysAgo(180)
    );
    insertAssign.run(
      'asg-midroc',
      'usr-midroc',
      'enterprise_head_office_admin',
      'enterprise',
      'ent-midroc',
      'MIDROC Head Office',
      'ent-midroc',
      null,
      null,
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.enterprise_head_office_admin),
      daysAgo(140)
    );
    insertAssign.run(
      'asg-sheraton',
      'usr-sheraton',
      'brand_admin',
      'brand',
      'brand-sheraton',
      'Sheraton',
      'ent-midroc',
      'brand-sheraton',
      null,
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.brand_admin),
      daysAgo(125)
    );
    insertAssign.run(
      'asg-haile',
      'usr-haile',
      'enterprise_head_office_admin',
      'enterprise',
      'ent-haile',
      'Haile Resort Head Office',
      'ent-haile',
      'brand-haile',
      null,
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.enterprise_head_office_admin),
      daysAgo(132)
    );
    insertAssign.run(
      'asg-stagioni',
      'usr-stagioni',
      'listing_manager',
      'listing',
      'list-stagioni',
      'Stagioni',
      null,
      null,
      'list-stagioni',
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.listing_manager),
      daysAgo(90)
    );
    insertAssign.run(
      'asg-aquaspa',
      'usr-aquaspa',
      'listing_manager',
      'listing',
      'list-aquaspa',
      'Aqua Spa',
      'ent-midroc',
      'brand-sheraton',
      'list-aquaspa',
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.listing_manager),
      daysAgo(110)
    );
    insertAssign.run(
      'asg-club',
      'usr-club',
      'listing_manager',
      'listing',
      'list-club',
      'Club',
      'ent-midroc',
      'brand-sheraton',
      'list-club',
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.listing_manager),
      daysAgo(108)
    );
    insertAssign.run(
      'asg-haile-hawassa',
      'usr-haile-hawassa',
      'branch_manager',
      'branch',
      'br-haile-hawassa',
      'Haile Resort Hawassa',
      'ent-haile',
      'brand-haile',
      null,
      'br-haile-hawassa',
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.branch_manager),
      daysAgo(120)
    );
    insertAssign.run(
      'asg-haile-addis',
      'usr-haile-addis',
      'branch_manager',
      'branch',
      'br-haile-addis',
      'Haile Resort Addis',
      'ent-haile',
      'brand-haile',
      null,
      'br-haile-addis',
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.branch_manager),
      daysAgo(115)
    );
    insertAssign.run(
      'asg-haile-ziway',
      'usr-haile-ziway',
      'branch_manager',
      'branch',
      'br-haile-ziway',
      'Haile Resort Ziway',
      'ent-haile',
      'brand-haile',
      null,
      'br-haile-ziway',
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.branch_manager),
      daysAgo(102)
    );
    insertAssign.run(
      'asg-haile-arbaminch',
      'usr-haile-arbaminch',
      'branch_manager',
      'branch',
      'br-haile-arbaminch',
      'Haile Resort Arba Minch',
      'ent-haile',
      'brand-haile',
      null,
      'br-haile-arbaminch',
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.branch_manager),
      daysAgo(98)
    );
    insertAssign.run(
      'asg-awash-ho',
      'usr-awash-ho',
      'enterprise_head_office_admin',
      'enterprise',
      'ent-awash',
      'Awash Capital Head Office',
      'ent-awash',
      null,
      null,
      null,
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.enterprise_head_office_admin),
      daysAgo(124)
    );

    // Insert the 8 Pending Invited Users + their role assignments + hashed temp creds
    for (const inv of pendingInvites) {
      insertUser.run(
        inv.id,
        inv.email,
        inv.name,
        inv.phone,
        inv.title,
        null,
        'pending_activation',
        'pending',
        0,
        null,
        daysAgo(inv.days)
      );
      insertTut.run(inv.id, 0, daysAgo(inv.days));
      insertAssign.run(
        `asg-${inv.id}`,
        inv.id,
        inv.role,
        inv.scopeType,
        inv.scopeId,
        inv.scopeName,
        inv.entId,
        inv.brandId,
        inv.listId,
        inv.branchId,
        JSON.stringify(ROLE_DEFAULT_PERMISSIONS[inv.role as keyof typeof ROLE_DEFAULT_PERMISSIONS]),
        daysAgo(inv.days)
      );
      insertTempCred.run(
        `tcred-${inv.id}`,
        inv.id,
        hashSecret('MRD-TEMP-DEMO-2026'),
        daysFromNow(2),
        daysAgo(inv.days)
      );
    }

    // 10. Stagioni Menus, 5 Categories, 24 Menu Items, Reservations, Operating Hours
    const insertMenu = db.prepare(
      `INSERT INTO menus (
        id, listing_id, name, description, menu_type, availability_schedule,
        start_date, end_date, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertMenu.run(
      'menu-stagioni-main',
      'list-stagioni',
      'Main Menu',
      'Signature seasonal Italian dining showcasing handmade pastas, wood-roasted cuts, and coastal antipasti.',
      'main',
      'Daily · 18:00 – 23:00',
      null,
      null,
      'published',
      daysAgo(60),
      daysAgo(2)
    );
    insertMenu.run(
      'menu-stagioni-lunch',
      'list-stagioni',
      'Lunch Menu',
      'Express diplomatic and business lunch service featuring artisanal primi and crisp garden plates.',
      'lunch',
      'Mon – Sat · 12:00 – 15:30',
      null,
      null,
      'published',
      daysAgo(55),
      daysAgo(3)
    );

    const insertMenuCat = db.prepare(
      'INSERT INTO menu_categories (id, menu_id, name, sort_order) VALUES (?, ?, ?, ?)'
    );
    const stagioniCats = [
      { id: 'mcat-starters', menuId: 'menu-stagioni-main', name: 'Starters', order: 1 },
      { id: 'mcat-pasta', menuId: 'menu-stagioni-main', name: 'Handmade Pasta', order: 2 },
      { id: 'mcat-mains', menuId: 'menu-stagioni-main', name: 'Main Courses', order: 3 },
      { id: 'mcat-desserts', menuId: 'menu-stagioni-main', name: 'Desserts', order: 4 },
      { id: 'mcat-drinks', menuId: 'menu-stagioni-main', name: 'Wines & Drinks', order: 5 },
      { id: 'mcat-lunch-plates', menuId: 'menu-stagioni-lunch', name: 'Lunch Plates', order: 1 },
    ];
    for (const c of stagioniCats) {
      insertMenuCat.run(c.id, c.menuId, c.name, c.order);
    }

    const insertMenuItem = db.prepare(
      `INSERT INTO menu_items (
        id, menu_id, category_id, name, description, price, currency,
        image_url, available, dietary_tags_json, prep_notes, sort_order, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ETB', ?, ?, ?, ?, ?, ?)`
    );

    const stagioniItems: Array<[string, string, string, string, number, string | null, number, string[], string]> = [
      // Starters (5)
      ['menu-stagioni-main', 'mcat-starters', 'Burrata Pugliese & Heirloom Tomato', 'Creamy Apulian burrata, marinated highland tomatoes, cold-pressed Ligurian olive oil, torn basil.', 1850, null, 1, ['Vegetarian', 'Gluten-Free'], 'Serve at cellar temperature'],
      ['menu-stagioni-main', 'mcat-starters', 'Beef Carpaccio Cipriani Style', 'Paper-thin prime Ethiopian tenderloin, wild arugula, shaved 36-month Parmigiano, lemon emulsion.', 2100, null, 1, ['Gluten-Free'], 'Slice to order'],
      ['menu-stagioni-main', 'mcat-starters', 'Charred Octopus & White Bean Purée', 'Wood-grilled Mediterranean octopus, rosemary cannellini velouté, charred Meyer lemon.', 2450, null, 1, ['Gluten-Free'], '12-minute grill finish'],
      ['menu-stagioni-main', 'mcat-starters', 'Vitello Tonnato Classico', 'Slow-poached veal loin, caperberry tuna sauce, crispy sourdough crostini.', 2200, null, 1, [], 'Chill plates beforehand'],
      ['menu-stagioni-main', 'mcat-starters', 'Artichoke & Pecorino Crudo', 'Shaved baby Roman artichokes, aged Pecorino Toscano, toasted pine nuts, mint.', 1650, null, 0, ['Vegetarian', 'Gluten-Free'], 'Seasonal shipment pending'],
      // Handmade Pasta (5)
      ['menu-stagioni-main', 'mcat-pasta', 'Tagliatelle al Tartufo Nero', 'Hand-rolled egg tagliatelle, Umbrian black truffle butter, aged Parmigiano-Reggiano.', 3150, '/src/assets/images/stagioni_pasta_dish_1795975537540.jpg', 1, ['Vegetarian'], 'Shave 6g truffle tableside'],
      ['menu-stagioni-main', 'mcat-pasta', 'Cacio e Pepe Tonnarelli', 'Fresh bronze-cut tonnarelli, toasted Sarawak black pepper, aged Pecorino Romano.', 2150, null, 1, ['Vegetarian'], 'Emulsify with pasta water'],
      ['menu-stagioni-main', 'mcat-pasta', 'Lobster & Saffron Ravioli', 'Silky hand-pinched ravioli filled with butter-poached lobster, bisque reduction, chives.', 3400, null, 1, [], 'Allergen: Shellfish'],
      ['menu-stagioni-main', 'mcat-pasta', 'Pappardelle al Ragù di Agnello', '8-hour braised highland lamb shoulder ragù, Sangiovese reduction, rosemary gremolata.', 2650, null, 1, [], 'Slow-braise batch prepared 10:00'],
      ['menu-stagioni-main', 'mcat-pasta', 'Acquerello Risotto ai Funghi Porcini', 'Aged Carnaroli risotto, wild porcini mushrooms, thyme oil, crisp sage.', 2500, null, 1, ['Vegetarian', 'Gluten-Free'], 'Allow 18 minutes to order'],
      // Main Courses (5)
      ['menu-stagioni-main', 'mcat-mains', 'Branzino al Forno', 'Whole oven-roasted Mediterranean sea bass, Taggiasca olives, roasted fennel, caper jus.', 3850, null, 1, ['Gluten-Free'], 'Fillet tableside on request'],
      ['menu-stagioni-main', 'mcat-mains', 'Bistecca alla Fiorentina (For Two)', 'Dry-aged 900g prime T-bone grilled over acacia embers, rosemary roasted potatoes, salsa verde.', 7900, null, 1, ['Gluten-Free'], 'Served medium-rare'],
      ['menu-stagioni-main', 'mcat-mains', 'Ossobuco alla Milanese', 'Braised veal shank, saffron risotto Milanese, citrus parsley gremolata.', 3600, null, 1, ['Gluten-Free'], 'Limited 12 portions nightly'],
      ['menu-stagioni-main', 'mcat-mains', 'Pollo al Mattone', 'Brick-pressed organic half chicken, Tuscan garlic-herb crust, charred broccolini.', 2750, null, 1, ['Gluten-Free'], '22-minute roast'],
      ['menu-stagioni-main', 'mcat-mains', 'Eggplant Parmigiana Timballo', 'Layered roasted aubergine, San Marzano passata, smoked scamorza, basil oil.', 2100, null, 0, ['Vegetarian'], 'Temporarily paused for dinner service'],
      // Desserts (4)
      ['menu-stagioni-main', 'mcat-desserts', 'Tiramisù della Casa', 'Savoiardi soaked in Ethiopian Sidamo espresso, mascarpone zabaglione, Valrhona cocoa.', 1250, null, 1, ['Vegetarian'], 'Dust cocoa immediately before pass'],
      ['menu-stagioni-main', 'mcat-desserts', 'Panna Cotta alla Vaniglia', 'Madagascar vanilla bean panna cotta, macerated highland strawberries, aged balsamic.', 1150, null, 1, ['Vegetarian', 'Gluten-Free'], 'Check set consistency'],
      ['menu-stagioni-main', 'mcat-desserts', 'Torta al Cioccolato Fondente', 'Warm flourless 70% dark chocolate torte, Piedmont hazelnut gelato.', 1350, null, 1, ['Vegetarian', 'Gluten-Free'], 'Warm 4 minutes'],
      ['menu-stagioni-main', 'mcat-desserts', 'Affogato al Caffè', 'House-churned fior di latte gelato drowned in double ristretto and amaretto crumble.', 980, null, 1, ['Vegetarian'], 'Pour espresso tableside'],
      // Wines & Drinks (3)
      ['menu-stagioni-main', 'mcat-drinks', 'Barolo DOCG Serralunga 2019 (Glass)', 'Structured Nebbiolo with dried rose, cherry, and cedar spice notes.', 2600, null, 1, ['Vegan', 'Gluten-Free'], 'Decant 45 minutes'],
      ['menu-stagioni-main', 'mcat-drinks', 'Negroni Stagioni', 'Small-batch botanical gin, Campari, Carpano Antica Formula, rosemary smoke.', 1450, null, 1, ['Vegan', 'Gluten-Free'], 'Large clear cube'],
      ['menu-stagioni-main', 'mcat-drinks', 'Acqua Panna / San Pellegrino 750ml', 'Chilled still or sparkling Italian mineral water.', 650, null, 1, ['Vegan', 'Gluten-Free'], 'Serve chilled with citrus'],
      // Lunch Menu items (2 -> total 24 items!)
      ['menu-stagioni-lunch', 'mcat-lunch-plates', 'Executive Two-Course Business Lunch', 'Choice of seasonal starter or handmade pasta paired with espresso and biscotti.', 2900, null, 1, [], 'Guaranteed 35-minute service'],
      ['menu-stagioni-lunch', 'mcat-lunch-plates', 'Grilled Sea Bream & Fennel Salad', 'Pan-seared sea bream fillet, shaved blood orange, crispy fennel, olive oil dressing.', 2800, null, 1, ['Gluten-Free'], 'Lunch service only'],
    ];

    stagioniItems.forEach(([menuId, catId, name, desc, price, img, avail, tags, prep], i) => {
      insertMenuItem.run(
        `mitem-${i + 1}`,
        menuId,
        catId,
        name,
        desc,
        price,
        img,
        avail,
        JSON.stringify(tags),
        prep,
        i + 1,
        daysAgo(i % 5)
      );
    });

    // Stagioni Reservations
    const insertRes = db.prepare(
      `INSERT INTO reservations (
        id, listing_id, guest_name, guest_email, guest_phone, party_size,
        reservation_date, reservation_time, table_number, status, special_requests, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const resSeed = [
      ['res-1', 'Amb. Claire Laurent', 'c.laurent@diplomatic.example', '+251 11 551 9001', 4, todayIsoDate(0), '12:30', 'T-04', 'completed', 'Quiet corner table for lunch briefing'],
      ['res-2', 'Dr. Yosef Mengesha', 'yosef.m@example.org', '+251 91 122 3344', 2, todayIsoDate(0), '13:15', 'T-02', 'seated', 'Gluten-free bread requested'],
      ['res-3', 'Sophia & Daniel Haddis', 'sophia.haddis@example.com', '+251 91 144 8810', 2, todayIsoDate(0), '19:00', 'T-07', 'confirmed', 'Anniversary dinner — window table'],
      ['res-4', 'Kaleb Tadesse (AU Delegation)', 'k.tadesse@example.org', '+251 91 180 2219', 6, todayIsoDate(0), '19:30', 'PR-01', 'confirmed', 'Private room, pre-selected Barolo'],
      ['res-5', 'Nadia Al-Mansoor', 'nadia.m@example.com', '+251 91 177 5402', 4, todayIsoDate(0), '20:15', 'T-09', 'pending', 'One vegetarian guest'],
      ['res-6', 'Henok Tesfaye', 'henok.t@example.com', '+251 91 130 9921', 3, todayIsoDate(0), '20:45', 'T-05', 'confirmed', 'Highchair not needed'],
      ['res-7', 'Elena Rossi', 'elena.rossi@example.it', '+251 91 195 1020', 2, todayIsoDate(1), '19:30', 'T-03', 'confirmed', 'Truffle tasting menu inquiry'],
      ['res-8', 'Samuel Bekele', 'samuel.b@example.com', '+251 91 160 4411', 5, todayIsoDate(1), '20:00', 'T-11', 'pending', 'Corporate dinner'],
      ['res-9', 'Mimi Gebre', 'mimi.g@example.com', '+251 91 124 7788', 2, todayIsoDate(0), '18:30', 'T-06', 'cancelled', 'Rescheduling to Friday'],
    ];
    for (const r of resSeed) {
      insertRes.run(
        r[0],
        'list-stagioni',
        r[1],
        r[2],
        r[3],
        r[4],
        r[5],
        r[6],
        r[7],
        r[8],
        r[9],
        daysAgo(2),
        daysAgo(0)
      );
    }

    // Operating Hours for Stagioni
    const insertHour = db.prepare(
      `INSERT INTO operating_hours (id, listing_id, day_of_week, is_open, open_time, close_time, service_notes)
       VALUES (?, 'list-stagioni', ?, ?, ?, ?, ?)`
    );
    const hoursSeed: Array<[string, number, string, string, string]> = [
      ['Monday', 1, '12:00', '22:30', 'Lunch 12:00–15:30 · Dinner 18:00–22:30'],
      ['Tuesday', 1, '12:00', '22:30', 'Lunch 12:00–15:30 · Dinner 18:00–22:30'],
      ['Wednesday', 1, '12:00', '22:30', 'Lunch 12:00–15:30 · Dinner 18:00–22:30'],
      ['Thursday', 1, '12:00', '23:00', 'Extended evening wine service'],
      ['Friday', 1, '12:00', '23:30', 'Full tasting & à la carte service'],
      ['Saturday', 1, '12:00', '23:30', 'Weekend lunch & dinner'],
      ['Sunday', 1, '12:30', '21:30', 'Sunday family pranzo & early dinner'],
    ];
    hoursSeed.forEach(([day, isOpen, openT, closeT, notes], i) => {
      insertHour.run(`oh-stag-${i + 1}`, day, isOpen, openT, closeT, notes);
    });

    // 11. Documents (Primarily Enterprise Creation Contracts with Version 1 & Renewed Version 2)
    const insertDoc = db.prepare(
      `INSERT INTO documents (
        id, enterprise_id, brand_id, branch_id, title, file_name, mime_type, size_bytes,
        category, uploaded_by_name, archived, content_preview,
        contract_group_id, version, contract_status, effective_date, expiry_date, parent_document_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const docsSeed: Array<[
      string, string, string | null, string | null, string, string, string, number,
      string, string, string, string | null, number, string, string | null, string | null, string | null, number
    ]> = [
      [
        'doc-midroc-v1', 'ent-midroc', null, null,
        'MIDROC Holding Group — Master Enterprise Contract', 'MIDROC_Master_Contract_v1_2025.pdf',
        'application/pdf', 2418200, 'Enterprise Contract', 'Elena Tesfaye',
        'Original onboarding contract uploaded during MIDROC Holding Group enterprise creation covering initial brand governance and sovereign workspace terms.',
        'cg-midroc', 1, 'superseded', daysAgo(395), daysAgo(30), null, 395
      ],
      [
        'doc-midroc-v2', 'ent-midroc', null, null,
        'MIDROC Holding Group — Master Enterprise Contract', 'MIDROC_Master_Contract_v2_Renewed_2026.pdf',
        'application/pdf', 2684500, 'Enterprise Contract', 'Elena Tesfaye',
        'Renewed 2026 Master Enterprise Contract expanding brand capacity ceiling to 8 primary brands and renewing Sovereign tier compliance terms.',
        'cg-midroc', 2, 'active', daysAgo(28), daysFromNow(337), 'doc-midroc-v1', 28
      ],
      [
        'doc-haile-v1', 'ent-haile', 'brand-haile', null,
        'Haile Resort — Master Enterprise Contract', 'Haile_Resort_Onboarding_Contract_v1.pdf',
        'application/pdf', 1942000, 'Enterprise Contract', 'Elena Tesfaye',
        'Initial Single Enterprise contract uploaded at onboarding covering Haile Resort primary brand and multi-branch operations. Approaching renewal date.',
        'cg-haile', 1, 'expiring_soon', daysAgo(351), daysFromNow(14), null, 351
      ],
      [
        'doc-horizon-v1', 'ent-horizon', null, null,
        'EthioHorizon Holdings — Master Enterprise Contract', 'EthioHorizon_Enterprise_Contract_v1.pdf',
        'application/pdf', 2104800, 'Enterprise Contract', 'Elena Tesfaye',
        'Initial Holding Group onboarding contract for EthioHorizon Holdings. Term ends within 10 days — renewed Version 2 contract required.',
        'cg-horizon', 1, 'expiring_soon', daysAgo(356), daysFromNow(9), null, 356
      ],
      [
        'doc-abyssinia-v1', 'ent-abyssinia', null, null,
        'Abyssinia Industrial Group — Master Enterprise Contract', 'Abyssinia_Industrial_Contract_v1.pdf',
        'application/pdf', 1756000, 'Enterprise Contract', 'Elena Tesfaye',
        'Original enterprise onboarding contract for Abyssinia Industrial Group. Term has ended; upload Version 2 renewed agreement to restore compliance.',
        'cg-abyssinia', 1, 'expired', daysAgo(378), daysAgo(13), null, 378
      ],
      [
        'doc-awash-v1', 'ent-awash', null, null,
        'Awash Capital Holding — Master Enterprise Contract', 'Awash_Capital_Contract_v1_2025.pdf',
        'application/pdf', 2810400, 'Enterprise Contract', 'Elena Tesfaye',
        'Initial onboarding enterprise contract for Awash Capital Holding financial services governance.',
        'cg-awash', 1, 'superseded', daysAgo(410), daysAgo(45), null, 410
      ],
      [
        'doc-awash-v2', 'ent-awash', null, null,
        'Awash Capital Holding — Master Enterprise Contract', 'Awash_Capital_Contract_v2_Renewed_2026.pdf',
        'application/pdf', 3110400, 'Enterprise Contract', 'Abebe Tsegaye',
        'Renewed 2026 banking governance contract incorporating NBE regulatory reporting addenda and annual renewal schedule.',
        'cg-awash', 2, 'active', daysAgo(42), daysFromNow(323), 'doc-awash-v1', 42
      ],
      [
        'doc-2', 'ent-midroc', 'brand-sheraton', null,
        'Sheraton Brand Governance & Licensing Schedule', 'Sheraton_Brand_Standards_v1.pdf',
        'application/pdf', 4120500, 'Brand Documents', 'Dawit Bekele',
        'Brand architecture guidelines covering owned brands (Aqua Spa, Club) and partner linking protocols.',
        'cg-sheraton-brand', 1, 'active', daysAgo(64), daysFromNow(301), null, 64
      ],
      [
        'doc-3', 'ent-midroc', 'brand-sheraton', null,
        'Stagioni Independent Linking Agreement', 'Stagioni_Linking_Addendum_v1.pdf',
        'application/pdf', 1185000, 'Legal Documents', 'Dawit Bekele',
        'Signed partner linking agreement confirming Stagioni Culinary Group Ltd retains 100% independent ownership.',
        'cg-stagioni-link', 1, 'active', daysAgo(82), daysFromNow(283), null, 82
      ],
      [
        'doc-4', 'ent-haile', 'brand-haile', 'br-haile-hawassa',
        'Haile Resort Hawassa HQ Operating License', 'Haile_Hawassa_HQ_License_2026.pdf',
        'application/pdf', 1842000, 'Branch Documents', 'Solomon Tadesse',
        'Primary headquarters operating certification for Lake Hawassa flagship resort property.',
        'cg-haile-hq', 1, 'active', daysAgo(88), daysFromNow(277), null, 88
      ],
    ];
    for (const d of docsSeed) {
      insertDoc.run(
        d[0], d[1], d[2], d[3], d[4], d[5], d[6], d[7],
        d[8], d[9], d[10], d[11], d[12], d[13], d[14], d[15], d[16], daysAgo(d[17])
      );
    }

    // 12. Audit Logs (Super Admin global security ledger)
    const insertAudit = db.prepare(
      `INSERT INTO audit_logs (
        id, actor_id, actor_name, actor_role, action, resource, resource_id,
        enterprise_id, enterprise_name, before_json, after_json, result, ip_address, correlation_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const audits = [
      ['aud-1', 'usr-super', 'Elena Tesfaye', 'Super Admin', 'enterprise.suspend', 'Enterprise', 'ent-abyssinia', 'ent-abyssinia', 'Abyssinia Industrial Group', '{"status":"active"}', '{"status":"suspended","reason":"Pending compliance attestation"}', 'success', '10.24.0.14', 'COR-98412A', 14],
      ['aud-2', 'usr-super', 'Elena Tesfaye', 'Super Admin', 'user.invite', 'Administrator', 'usr-inv-1', 'ent-midroc', 'MIDROC', null, '{"email":"moha.brand@demo.enterprise.local","role":"brand_admin","scope":"MOHA"}', 'success', '10.24.0.14', 'COR-98425B', 2],
      ['aud-3', 'usr-midroc', 'Dawit Bekele', 'Enterprise Head Office Admin', 'linking_request.approve', 'LinkingRequest', 'lreq-stagioni-hist', 'ent-midroc', 'MIDROC', '{"status":"pending"}', '{"status":"approved","ownershipTransferred":false}', 'success', '10.24.1.88', 'COR-98104C', 82],
      ['aud-4', 'usr-haile', 'Solomon Tadesse', 'Enterprise Head Office Admin', 'branch.create', 'Branch', 'br-haile-arbaminch', 'ent-haile', 'Haile Resort', null, '{"name":"Haile Resort Arba Minch","isHeadquarters":false}', 'success', '10.24.2.41', 'COR-98219D', 96],
      ['aud-5', 'usr-sheraton', 'Hanna Girma', 'Brand Admin', 'listing.create', 'Listing', 'list-club', 'ent-midroc', 'MIDROC', null, '{"name":"Club","ownerType":"owned"}', 'success', '10.24.1.92', 'COR-98190E', 108],
      ['aud-6', 'usr-super', 'Elena Tesfaye', 'Super Admin', 'enterprise.suspend', 'Enterprise', 'ent-riftmotors', 'ent-riftmotors', 'Rift Valley Motors', '{"status":"active"}', '{"status":"suspended","reason":"Voluntary compliance hold"}', 'success', '10.24.0.14', 'COR-98301F', 19],
      ['aud-7', 'usr-stagioni', 'Marco Bellini', 'Listing Manager', 'enterprise.view', 'Enterprise', 'ent-midroc', 'ent-midroc', 'MIDROC', null, '{"reason":"Scope boundary enforced"}', 'denied', '10.24.4.17', 'COR-98480G', 1],
      ['aud-8', 'usr-super', 'Elena Tesfaye', 'Super Admin', 'subscription.update', 'Subscription', 'sub-ent-horizon', 'ent-horizon', 'EthioHorizon Holdings', '{"status":"active"}', '{"status":"expiring"}', 'success', '10.24.0.14', 'COR-98492H', 3],
    ];
    for (const a of audits) {
      insertAudit.run(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], a[12], a[13], daysAgo(a[14] as number));
    }

    // 13. Activity Logs (Scoped per enterprise / brand / listing)
    const insertAct = db.prepare(
      `INSERT INTO activity_logs (
        id, scope_type, scope_id, enterprise_id, brand_id, listing_id,
        actor_name, activity, affected_resource, outcome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const acts = [
      ['act-1', 'enterprise', 'ent-midroc', 'ent-midroc', 'brand-moha', null, 'Dawit Bekele', 'Invited MOHA Brand Administrator', 'MOHA Brand Setup', 'pending', 2],
      ['act-2', 'enterprise', 'ent-midroc', 'ent-midroc', 'brand-sheraton', 'list-caffeverde', 'Caffè Verde Addis', 'Submitted business linking request to Sheraton', 'Caffè Verde Addis', 'pending', 2],
      ['act-3', 'enterprise', 'ent-midroc', 'ent-midroc', 'brand-sheraton', 'list-stagioni', 'Dawit Bekele', 'Approved independent linking relationship for Stagioni', 'Stagioni', 'completed', 82],
      ['act-4', 'brand', 'brand-sheraton', 'ent-midroc', 'brand-sheraton', 'list-aquaspa', 'Hanna Girma', 'Updated Aqua Spa thermal wellness module schedule', 'Aqua Spa', 'completed', 4],
      ['act-5', 'brand', 'brand-sheraton', 'ent-midroc', 'brand-sheraton', 'list-club', 'Hanna Girma', 'Assigned Yonas Alemu as Club Listing Manager', 'Club', 'completed', 11],
      ['act-6', 'brand', 'brand-sheraton', 'ent-midroc', 'brand-sheraton', 'list-stagioni', 'Hanna Girma', 'Reviewed Stagioni published dinner menu link', 'Stagioni', 'completed', 6],
      ['act-7', 'enterprise', 'ent-haile', 'ent-haile', 'brand-haile', null, 'Solomon Tadesse', 'Verified Hawassa flagship headquarters designation', 'Haile Resort Hawassa', 'completed', 5],
      ['act-8', 'enterprise', 'ent-haile', 'ent-haile', 'brand-haile', null, 'Solomon Tadesse', 'Uploaded Q3 multi-branch safety inspection workbook', 'Q3 Safety Audit', 'completed', 21],
      ['act-9', 'enterprise', 'ent-haile', 'ent-haile', 'brand-haile', null, 'Mekdes Assefa', 'Updated Addis branch occupancy forecast to 91%', 'Haile Resort Addis', 'completed', 1],
      ['act-10', 'listing', 'list-stagioni', null, null, 'list-stagioni', 'Marco Bellini', 'Marked Artichoke & Pecorino Crudo temporarily unavailable', 'Main Menu', 'completed', 1],
      ['act-11', 'listing', 'list-stagioni', null, null, 'list-stagioni', 'Marco Bellini', 'Confirmed diplomatic delegation private dining table PR-01', 'Reservation #res-4', 'completed', 0],
      ['act-12', 'listing', 'list-stagioni', null, null, 'list-stagioni', 'Marco Bellini', 'Published updated Executive Business Lunch pricing', 'Lunch Menu', 'completed', 3],
    ];
    for (const ac of acts) {
      insertAct.run(ac[0], ac[1], ac[2], ac[3], ac[4], ac[5], ac[6], ac[7], ac[8], ac[9], daysAgo(ac[10] as number));
    }

    // 14. Role-Specific Notifications
    const insertNotif = db.prepare(
      `INSERT INTO notifications (id, user_id, category, title, message, target_route, read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const notifs = [
      // Super Admin
      ['ntf-1', 'usr-super', 'subscriptions', 'EthioHorizon subscription expiring in 14 days', 'Annual Sovereign plan renewal requires confirmation before capacity locks.', '/platform/subscriptions', 0, 1],
      ['ntf-2', 'usr-super', 'approvals', '3 linking requests awaiting brand review', 'Pending independent partner requests across Sheraton, MOHA, and Kuriftu.', '/platform/linking-requests', 0, 2],
      ['ntf-3', 'usr-super', 'security', '2 suspended enterprises require compliance review', 'Abyssinia Industrial Group and Rift Valley Motors remain in suspended governance status.', '/platform/enterprises', 0, 4],
      ['ntf-4', 'usr-super', 'invitations', '8 administrator invitations pending activation', 'Temporary onboarding credentials expire within 48 hours of issuance.', '/platform/administrators', 1, 5],
      // MIDROC Head Office
      ['ntf-5', 'usr-midroc', 'approvals', 'New linking request for Sheraton', 'Caffè Verde Addis requested a Featured Hospitality Partner link with Sheraton.', '/enterprise/ent-midroc/linked-businesses', 0, 2],
      ['ntf-6', 'usr-midroc', 'operations', 'MOHA brand setup remains in Draft', 'Complete brand profile and activate MOHA once its Brand Administrator activates.', '/enterprise/ent-midroc/brands', 0, 3],
      ['ntf-7', 'usr-midroc', 'invitations', 'MOHA Brand Administrator invitation pending', 'Tewodros Mulugeta has not yet activated his temporary onboarding credential.', '/enterprise/ent-midroc/administrators', 0, 2],
      // Sheraton Brand Admin
      ['ntf-8', 'usr-sheraton', 'approvals', 'Caffè Verde Addis requested linking', 'Review requested permissions and verify independent ownership terms.', '/brand/brand-sheraton/linked-businesses', 0, 2],
      ['ntf-9', 'usr-sheraton', 'operations', 'Aqua Spa monthly booking volume up 14%', 'Thermal wellness suites achieved peak weekend utilization.', '/brand/brand-sheraton/listings', 0, 3],
      ['ntf-10', 'usr-sheraton', 'invitations', 'Pending Listing Manager activation', 'Eyasu Mengistu was invited for Club operations support.', '/brand/brand-sheraton/administrators', 1, 1],
      // Haile Resort Head Office
      ['ntf-11', 'usr-haile', 'operations', 'Branch capacity at 4 of 6 locations', 'Two branch entitlements remain under your Multi-Branch Scale plan.', '/enterprise/ent-haile/branches', 0, 1],
      ['ntf-12', 'usr-haile', 'invitations', 'Addis regional operations invitation pending', 'Rahel Negash has a pending invitation awaiting first-login activation.', '/enterprise/ent-haile/administrators', 0, 1],
      ['ntf-13', 'usr-haile', 'system', 'Hawassa confirmed as active Headquarters', 'Quarterly headquarters governance verification completed.', '/enterprise/ent-haile/branches', 1, 5],
      // Stagioni Manager
      ['ntf-14', 'usr-stagioni', 'operations', 'New dinner reservation pending confirmation', 'Nadia Al-Mansoor requested a table for 4 tonight at 20:15.', '/listing/list-stagioni/reservations', 0, 0],
      ['ntf-15', 'usr-stagioni', 'operations', '2 menu items marked unavailable', 'Artichoke & Pecorino Crudo and Eggplant Parmigiana are hidden from guest menus.', '/listing/list-stagioni/menu', 0, 1],
      ['ntf-16', 'usr-stagioni', 'system', 'Reservation #res-9 cancelled by guest', 'Table T-06 at 18:30 has been released back to open inventory.', '/listing/list-stagioni/reservations', 1, 0],
    ];
    for (const n of notifs) {
      insertNotif.run(n[0], n[1], n[2], n[3], n[4], n[5], n[6], daysAgo(n[7] as number));
    }

    // 15. Initial Email Outbox history
    const insertEmail = db.prepare(
      `INSERT INTO email_outbox (id, recipient_email, event_type, subject, status, attempts, created_at)
       VALUES (?, ?, ?, ?, 'delivered', 1, ?)`
    );
    insertEmail.run('eml-1', 'moha.brand@demo.enterprise.local', 'administrator_invitation', 'You have been invited to Meridian Enterprise (MOHA)', daysAgo(2));
    insertEmail.run('eml-2', 'haile.finance@demo.enterprise.local', 'administrator_invitation', 'You have been invited to Meridian Enterprise (Haile Resort)', daysAgo(1));
    insertEmail.run('eml-3', 'midroc.admin@demo.enterprise.local', 'linking_request_received', 'New business linking request for Sheraton', daysAgo(2));

    // 16. Seed Sample Brand Public Listing & Customer-Facing Brand Design for Sheraton
    db.prepare(
      `INSERT INTO brand_public_listings (
        id, brand_id, enterprise_id, title, tagline, category, description,
        location, relative_location, latitude, longitude,
        contact_email, contact_phone, website, social_links_json,
        manager_id, opening_hours_json, amenities_json, featured_services_json,
        cover_image, gallery_images_json, video_url, status, created_by_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`
    ).run(
      'pub-sheraton',
      'brand-sheraton',
      'ent-midroc',
      'Sheraton Addis Luxury Collection',
      'Flagship Ethiopian sanctuary of thermal wellness, private villas, and curated fine dining.',
      'Luxury Hotels & Hospitality',
      'Set across lush landscaped grounds in the heart of Addis Ababa, Sheraton Addis offers bespoke suites, private executive villas, mineral thermal pools, and signature culinary partnerships.',
      'Taitu Street, Kirkos Sub-City, Addis Ababa',
      '300m northeast of National Palace & 450m south of Menelik II Square',
      9.0192,
      38.7618,
      'concierge@sheraton.demo.enterprise.local',
      '+251 11 517 1717',
      'https://sheraton.midroc.demo.enterprise.local',
      JSON.stringify({
        instagram: 'https://instagram.com/sheratonaddis',
        linkedin: 'https://linkedin.com/company/sheraton-addis',
        facebook: 'https://facebook.com/sheratonaddis',
      }),
      'usr-sheraton',
      JSON.stringify([
        { day: 'Monday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: '24/7 Concierge & Front Desk' },
        { day: 'Tuesday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: '24/7 Concierge & Front Desk' },
        { day: 'Wednesday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: '24/7 Concierge & Front Desk' },
        { day: 'Thursday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: '24/7 Concierge & Front Desk' },
        { day: 'Friday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: '24/7 Concierge & Front Desk' },
        { day: 'Saturday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: 'Weekend Garden Brunch' },
        { day: 'Sunday', isOpen: true, openTime: '00:00', closeTime: '23:59', notes: 'Weekend Garden Brunch' },
      ]),
      JSON.stringify([
        'Mineral Thermal Pools',
        'Private Executive Villas',
        '24/7 Concierge',
        'Valet & Airport Limousine',
        'Spa & Hydrotherapy',
        'Executive Business Lounge',
        'High-Speed Fiber Wi-Fi',
        'Grand Ballroom & Events',
      ]),
      JSON.stringify([
        {
          id: 'fs-1',
          title: 'Aqua Spa Thermal Ritual',
          description: 'Full-day mineral hydrotherapy circuit, aromatherapy massage, and private relaxation pavilion.',
          priceLabel: '$145 / guest',
          badge: 'Signature',
        },
        {
          id: 'fs-2',
          title: 'Diplomatic Villa Hospitality',
          description: 'Multi-bedroom private residence with dedicated butler service and private heated pool.',
          priceLabel: 'From $950 / night',
          badge: 'VIP',
        },
        {
          id: 'fs-3',
          title: 'Stagioni Chef’s Tasting Table',
          description: 'Curated Italian fine dining experience with sommelier pairings via our linked culinary partner.',
          priceLabel: '$110 / guest',
          badge: 'Partner Dining',
        },
      ]),
      '/src/assets/images/sheraton_property_cover_1795975535964.jpg',
      JSON.stringify([
        '/src/assets/images/sheraton_property_cover_1795975535964.jpg',
        '/src/assets/images/aqua_spa_sanctuary_1795975538230.jpg',
        '/src/assets/images/stagioni_dining_room_1795975537681.jpg',
      ]),
      '',
      'usr-midroc',
      daysAgo(14),
      daysAgo(3)
    );

    db.prepare(
      `INSERT INTO brand_designs (
        id, brand_id, enterprise_id, template_id, template_name, title, version, status,
        blocks_json, theme_config_json, linked_listing_ids_json,
        decision_reason, decided_by_name, decided_at, submitted_by_name, submitted_at,
        parent_design_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    ).run(
      'bdes-sheraton-v1',
      'brand-sheraton',
      'ent-midroc',
      'tpl-editorial-luxury',
      'Editorial Luxury Showcase',
      'Sheraton Addis Customer Experience',
      JSON.stringify([
        {
          id: 'blk-hero',
          type: 'hero',
          title: 'Sheraton Addis Luxury Collection',
          subtitle: 'Addis Ababa’s premier luxury sanctuary of hospitality, wellness, and culinary heritage.',
          variant: 'editorial',
          visible: true,
        },
        {
          id: 'blk-about',
          type: 'about',
          title: 'Our Heritage & Sanctuary',
          content: 'Luxury Collection flagship hotel in Addis Ababa featuring private villas, thermal pools, fine dining partners, and executive club venues.',
          variant: 'split',
          visible: true,
        },
        {
          id: 'blk-services',
          type: 'featured_services',
          title: 'Curated Signature Experiences',
          subtitle: 'Handpicked wellness, suite, and dining privileges.',
          variant: 'card',
          visible: true,
        },
        {
          id: 'blk-linked',
          type: 'linked_businesses',
          title: 'Featured Linked Culinary & Lifestyle Partners',
          subtitle: 'Independent partner venues officially connected with Sheraton.',
          variant: 'card',
          visible: true,
          selectedLinkedIds: ['list-stagioni'],
        },
        {
          id: 'blk-hours',
          type: 'hours',
          title: 'Opening & Service Hours',
          variant: 'minimal',
          visible: true,
        },
        {
          id: 'blk-location',
          type: 'location',
          title: 'Location & Directions',
          variant: 'split',
          visible: true,
        },
      ]),
      JSON.stringify({
        accentColor: '#D65D38',
        layoutStyle: 'editorial',
        showLinkedBusinesses: true,
      }),
      JSON.stringify(['list-stagioni']),
      'Approved for live customer showcase — brand assets, hours, and Stagioni partner attribution verified.',
      'Elena Tesfaye',
      daysAgo(5),
      'Dawit Bekele',
      daysAgo(6),
      daysAgo(7),
      daysAgo(5)
    );
  });

  runSeed();
}

export function clearDemoData(): void {
  initSchema();

  const runClear = db.transaction(() => {
    const tables = [
      'unassigned_dismissals',
      'brand_design_change_requests',
      'brand_designs',
      'brand_public_listings',
      'idempotency_keys',
      'email_outbox',
      'tutorial_progress',
      'activity_logs',
      'audit_logs',
      'notifications',
      'operating_hours',
      'reservations',
      'menu_items',
      'menu_categories',
      'menus',
      'documents',
      'branches',
      'linking_requests',
      'listing_relationships',
      'listings',
      'brands',
      'subscriptions',
      'enterprises',
      'subscription_plans',
      'industry_subcategories',
      'industries',
      'user_sessions',
      'password_reset_tokens',
      'temporary_credentials',
      'role_assignments',
      'users',
      'platform_settings',
    ];
    for (const t of tables) {
      db.exec(`DELETE FROM ${t}`);
    }

    const now = new Date().toISOString();
    const demoPasswordHash = hashSecret('MeridianDemo!2026');

    // 1. Platform Settings & Clean Workspace Marker
    const insertSetting = db.prepare(
      'INSERT OR REPLACE INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    );
    insertSetting.run(
      'governance',
      JSON.stringify({
        platformName: 'Meridian Enterprise',
        tempCredentialExpiryHours: 48,
        sessionTimeoutMinutes: 43200,
        enforceMfaForSuperAdmin: true,
        maxBrandsHardLimit: 50,
        maxBranchesHardLimit: 100,
        auditRetentionDays: 2555,
      }),
      now
    );
    insertSetting.run('data_mode', JSON.stringify({ mode: 'clean' }), now);

    // 2. Reference Industries & Subcategories (so brand category dropdowns work immediately)
    const industrySeed: Array<{
      id: string;
      name: string;
      description: string;
      subs: string[];
    }> = [
      {
        id: 'ind-fin',
        name: 'Financial Services & Banks',
        description: 'Regulated commercial banks, retail and private banks, microfinance, insurance, and capital market institutions.',
        subs: [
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
        id: 'ind-tel',
        name: 'Telecommunications & Technology',
        description: 'Network operators, fiber broadband, enterprise cloud, and digital platforms.',
        subs: ['Telecommunications', 'Internet Service Providers', 'Software and IT', 'Digital Services'],
      },
      {
        id: 'ind-real',
        name: 'Real Estate & Construction',
        description: 'Commercial and residential development, property management, and civil works.',
        subs: ['Real Estate Development', 'Property Management', 'Construction', 'Architecture and Engineering'],
      },
      {
        id: 'ind-hosp',
        name: 'Hospitality & Tourism',
        description: 'Hotels, resorts, fine dining restaurants, travel operators, and leisure destinations.',
        subs: ['Hotels and Resorts', 'Restaurants and Fine Dining', 'Travel and Tourism', 'Leisure and Recreation'],
      },
      {
        id: 'ind-fb',
        name: 'Food & Beverage',
        description: 'Food processing, beverage bottling, wholesale distribution, and culinary retail.',
        subs: ['Food Manufacturing', 'Beverage Production', 'Distribution', 'Retail Food'],
      },
      {
        id: 'ind-health',
        name: 'Healthcare',
        description: 'Hospitals, specialty clinics, pharmaceutical suppliers, and diagnostics.',
        subs: ['Hospitals', 'Clinics', 'Pharmaceuticals', 'Diagnostic Services'],
      },
      {
        id: 'ind-retail',
        name: 'Retail & Commerce',
        description: 'Supermarket chains, consumer retail networks, wholesale trade, and e-commerce.',
        subs: ['Supermarkets', 'Consumer Retail', 'Wholesale and Distribution', 'E-commerce'],
      },
      {
        id: 'ind-edu',
        name: 'Education',
        description: 'Academic campuses, private schools, universities, and vocational training centers.',
        subs: ['Schools', 'Universities', 'Training Institutions'],
      },
      {
        id: 'ind-trans',
        name: 'Transportation & Logistics',
        description: 'Aviation, freight forwarding, regional transport, and bonded warehousing.',
        subs: ['Airlines', 'Logistics', 'Transportation', 'Warehousing'],
      },
      {
        id: 'ind-mfg',
        name: 'Manufacturing & Industry',
        description: 'Industrial plants, automotive assembly, textiles, and raw material processing.',
        subs: ['Industrial Manufacturing', 'Automotive', 'Textile and Apparel', 'Industrial Processing'],
      },
      {
        id: 'ind-prof',
        name: 'Professional Services',
        description: 'Management consulting, corporate law, auditing, and enterprise advisory.',
        subs: ['Consulting', 'Legal Services', 'Accounting', 'Business Services'],
      },
    ];

    const insertInd = db.prepare(
      'INSERT INTO industries (id, name, description, sort_order, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    );
    const insertSub = db.prepare(
      'INSERT INTO industry_subcategories (id, industry_id, name, sort_order, archived) VALUES (?, ?, ?, ?, 0)'
    );
    industrySeed.forEach((ind, idx) => {
      insertInd.run(ind.id, ind.name, ind.description, idx + 1, now);
      ind.subs.forEach((subName, sIdx) => {
        insertSub.run(`${ind.id}-sub-${sIdx + 1}`, ind.id, subName, sIdx + 1);
      });
    });

    // 3. Reference Subscription Plans (so new enterprises can pick a plan)
    const insertPlan = db.prepare(
      `INSERT INTO subscription_plans
       (id, name, audience, monthly_price_usd, annual_price_usd, max_brands, max_branches, included_modules_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertPlan.run(
      'plan-growth',
      'Enterprise Growth',
      'For single-brand organizations operating up to 5 locations',
      890,
      8900,
      2,
      5,
      JSON.stringify(['Brand Profile', 'Branch Directory', 'Documents', 'Standard Analytics'])
    );
    insertPlan.run(
      'plan-scale',
      'Multi-Branch Scale',
      'For national single enterprises with regional branch operations',
      1850,
      18500,
      3,
      15,
      JSON.stringify(['Brand Profile', 'Branch Operations', 'HQ Governance', 'Hospitality & Bookings', 'Document Center', 'Executive Exports'])
    );
    insertPlan.run(
      'plan-sovereign',
      'Holding Sovereign',
      'For diversified holding groups managing multiple independent brands',
      3900,
      39000,
      12,
      40,
      JSON.stringify(['Multi-Brand Governance', 'Owned & Linked Listings', 'Fine Dining & Spa Modules', 'Custom RBAC', 'Document Vault', 'Priority Audit Exports'])
    );

    // 4. Preserve Super Admin account so the user stays signed in to create everything from scratch
    db.prepare(
      `INSERT INTO users (
        id, email, full_name, phone, job_title, password_hash,
        account_status, invitation_status, mfa_enabled, theme_preference, last_active_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', 'activated', 1, 'light', ?, ?)`
    ).run(
      'usr-super',
      'superadmin@demo.enterprise.local',
      'Elena Tesfaye',
      '+251 11 550 1001',
      'Platform Governance Director',
      demoPasswordHash,
      now,
      now
    );
    db.prepare(
      'INSERT INTO tutorial_progress (user_id, completed, current_step, updated_at) VALUES (?, 1, 0, ?)'
    ).run('usr-super', now);
    db.prepare(
      `INSERT INTO role_assignments (
        id, user_id, role, scope_type, scope_id, scope_name,
        enterprise_id, brand_id, listing_id, branch_id, permissions_json, status, created_at
      ) VALUES (?, ?, 'super_admin', 'platform', NULL, 'Meridian Platform', NULL, NULL, NULL, NULL, ?, 'active', ?)`
    ).run('asg-super', 'usr-super', JSON.stringify(ROLE_DEFAULT_PERMISSIONS.super_admin), now);
  });

  runClear();
}
