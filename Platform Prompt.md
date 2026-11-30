MERIDIAN ENTERPRISE — COMPLETE PLATFORM SPECIFICATION & BUILD PROMPT

================================================================================
1. PLATFORM PURPOSE & HIGH-LEVEL ARCHITECTURE
================================================================================

Build Meridian Enterprise, a full-stack multi-enterprise organizational governance, brand showcase, branch operations, and venue management web application designed with a warm editorial institutional aesthetic.

Technical stack:
- Frontend: React 19, TypeScript, Vite, Tailwind CSS v4, Motion (motion/react) for subtle transitions and drawers, Recharts for executive charts (PieChart, BarChart, AreaChart), and Solar Icons via @iconify/react (@iconify-json/solar).
- Backend: Node.js, Express API server mounted at /api alongside Vite middleware on port 3000.
- Database: SQLite via better-sqlite3 with WAL mode enabled, foreign keys enforced, automatic schema initialization and non-destructive ALTER TABLE column migrations on boot, plus full seed and clean-slate (zero-demo-data) reset capabilities.
- Security & Validation: Zod schema validation on every endpoint, scrypt salted password and temporary credential hashing, SHA-256 hashed Bearer session tokens, sliding session inactivity window (minimum 7 days, default 30 days / 43,200 minutes), idempotency key support for enterprise creation, and strict multi-tenant RBAC isolation.

The core organizational hierarchy supports two distinct enterprise structures:
1. Holding Groups: Multi-brand parent organizations (example seeded entity: MIDROC Investment Group PLC / MIDROC Head Office) that operate multiple independent Primary Brands (such as Sheraton and MOHA Soft Drinks). Each primary brand can have Brand Public Listings, Owned Brands/Venues (such as Aqua Spa & Wellness Club), Linked Independent Partner Businesses (such as Stagioni Restaurant, which retains independent ownership while associating under an approved relationship), Customer-Facing Brand Designs created by Head Office and approved by Super Admin, and scoped Brand Administrators or Venue Managers.
2. Single Enterprises: Single-brand multi-location organizations (example seeded entity: Haile Hotels & Resorts PLC / Haile Resort Head Office) constrained to one primary brand that scales through regional Branches (such as Hawassa Flagship, Ziway Lakefront, Arba Minch Ridge, Adama Executive), with exactly one Branch designated as Headquarters at any time and Branch Managers operating individual locations.

================================================================================
2. VISUAL DESIGN SYSTEM, LAYOUT & SHELL
================================================================================

Color Tokens & Modes:
- Light Mode (default):
  - Canvas background (--bg-canvas): #F5F5F2 (warm stone off-white)
  - Primary card/surface background (--bg-surface): #FFFFFF
  - Elevated panel/input background (--bg-elevated): #FAFAF8
  - Primary text ink (--text-primary): #20221F
  - Secondary muted text (--text-secondary): #686D66
  - Subtle hairline borders (--border-subtle): #E6E7E1
  - Primary accent (--accent-primary): #D65D38 (warm terracotta), hover #B94B2D, soft fill rgba(214, 93, 56, 0.08)
  - Semantic statuses: Success #267A55, Warning #A96B19, Danger #B84444, Info #426C9C
- Dark Mode (.dark):
  - Canvas #141513, Surface #1B1D1A, Elevated #222521, Text #ECEDE8, Muted #9B9F98, Border #2D302B, Accent #E06B47 (hover #EB7C5A), Success #3AA675, Warning #D49438, Danger #DB6060, Info #6693C4
- Personalization Accent Palettes (calibrated for both light and dark modes):
  - Terracotta (default #D65D38 / #E06B47)
  - Emerald (#1F7A54 / #34A876)
  - Cobalt (#2B5EA7 / #578EE0)
  - Burgundy (#8C2D46 / #CC5877)
  - Amber Gold (#B46917 / #DE923B)
  - Slate Graphite (#3C4A57 / #8BA0B5)
- Personalization Font Pairings:
  - Editorial Classic (default): Instrument Serif for display/editorial headings (font-editorial), Manrope for UI body, JetBrains Mono for codes, IDs, coordinates, and passwords
  - Executive Modern: Playfair Display + Plus Jakarta Sans
  - Architectural Minimal: Fraunces + Inter
  - Contemporary Sans: Space Grotesk + DM Sans

Persistent Application Shell (AppShell):
- Left Sidebar (248px expanded on desktop, 72px collapsed, slide-over drawer on mobile with body scroll lock):
  - Workspace Context Header (68px height): Square accent badge with distinct role Solar icon, active scope name (e.g., Meridian, MIDROC Head Office, Sheraton, Haile Resort, Stagioni Restaurant, or active branch name), and role subtitle, plus collapse/expand toggle.
  - Dynamically built role-aware navigation groups (Overview, Organization, Operations, Governance, Brand, Locations, People, Businesses, Hospitality, Insights, Management, System/Account).
  - Sidebar Footer: Current active user card + button to open the Role Switcher Drawer.
- Top Sticky Header (68px height):
  - Left side: Mobile menu hamburger button and computed multi-level Breadcrumbs (e.g., Platform / Operational Attention, Brand / Public Listing / Showcase, Scope / Branches / Branch Details).
  - Right side controls (left to right):
    1. Business / Brand / Branch Operation Switcher Dropdown: Displays the active scope icon, scope name, and badge count when multiple operations are assigned. Clicking opens a searchable dropdown grouped into Your Assigned Operations, Brands, Branches, and Businesses & Venues. Selecting any item calls the backend switch endpoint, updates the active role assignment, reconfigures sidebar navigation and permissions, and navigates directly to that operation's dashboard or branch detail workspace.
    2. Global Search trigger button (opens Command Palette modal with Cmd/Ctrl+K keyboard shortcut).
    3. Theme cycler button (cycles Light, Dark, and System modes).
    4. Notification Center popover with unread badge count, category/timestamp rows, Mark All Read button, and deep-link click navigation.
    5. User Profile dropdown menu showing full name, email, active role icon label, active scope name, links to Profile & Security Settings, Switch Demo Role drawer trigger, Test First-Login Onboarding preview, and Sign Out.
- Shared UI Primitives:
  - PageHeader: Optional kicker, large serif heading (font-editorial text-3xl/4xl), subtitle, right-aligned primary action button(s), separated by bottom hairline border.
  - StatusIndicator: Consistent icon + color text pills for active, approved, published, confirmed, completed, activated, success, delivered, seated (green); draft, pending, pending_activation, expiring, expiring_soon, past_due, inactive (amber); suspended, declined, revoked, cancelled, no_show, denied, failure, expired (red); archived, unlinked, superseded (muted).
  - ActionMenu: Portal-rendered floating dropdown anchored safely inside the viewport with optional dividers, disabled reasons, and destructive red styling.
  - Modal: Portal dialog with ESC key dismissal, backdrop click dismissal, body scroll lock, configurable size (sm, md, lg), header title/description, scrollable body, and footer actions.
  - EditorialCover: Rounded image banner with dark gradient scrim fallback when no cover image is set.
  - CapacityBar: Proportional progress bar turning amber above 80% and red when capacity is reached.
  - Toast notifications stack anchored bottom-right.

================================================================================
3. SHARED INTERACTIVE COMPONENTS & LOCATION INTELLIGENCE
================================================================================

3.1 Interactive Location Picker With Area Map & Instant Auto-Suggest (LocationPickerWithMap)
Used across all location-based inputs (Create Enterprise, Enterprise Profile editing, Create Owned Brand, Create Branch, Branch Detail Profile editing, Brand Public Listing creation/editing, and Restaurant/Venue Profile editing):
- Address / Area Search Input:
  - Instant local auto-suggest triggers immediately from the first character typed (1+ characters, without waiting to finish typing) against curated Ethiopian & international districts, landmarks, streets, and hospitality hubs (such as Bole International Airport corridor, Kazanchis Business District, Piazza, Meskel Square, Entoto Hill, Hawassa Lakefront, Lake Babogaya Bishoftu, Lake Langano, Ziway, Adama, Arba Minch, Bahir Dar, Gondar, Lalibela, Nairobi Westlands, Kigali City Center, Dubai Downtown), alongside live debounced Nominatim OpenStreetMap geocoding fallback when available.
  - Clicking a suggestion populates country, city, address, latitude, longitude, and relative location notes automatically.
- Relative Location Field:
  - Free-text landmark guidance field (e.g., "180m east of Bole Medhanialem Cathedral, behind Atlas junction") that stays synced with map pins.
- Interactive Area Map Canvas:
  - Embedded interactive SVG street/landmark/river/topography canvas centered on the selected latitude/longitude with zoom in, zoom out, reset to district center, and Quick Landmark Presets (e.g., Bole Medhanialem, Kazanchis ECA, Meskel Square, Lake Hawassa, Lake Babogaya).
  - Clicking anywhere on the map moves the pin, recalculates precise latitude and longitude (5-6 decimal places), and computes the distance in meters/kilometers and compass direction relative to the nearest landmark (automatically generating a relative location string when empty or when user pins a new spot).
  - Coordinate readout badge showing exact lat/lng and pin status.

3.2 Assign Manager With Temporary Password Modal (AssignManagerModal)
Used wherever a role or workspace is unassigned (Unassigned Enterprise directory rows, Enterprise Detail workspace, Administrators unassigned queue, Head Office dashboard/brands tab, Haile Resort branches table, Branch Detail staff tab, and Brand Public Listing manager assignment):
- Dual-mode selector:
  1. New Manager + Temp Password: Full name, work email, phone, job title, editable/regenerable one-time temporary password (format MRD-XXXX-XXXX with show/hide toggle), automatically saved as a hashed temporary credential with a 48-hour default expiry.
  2. Assign Existing Admin: Dropdown listing existing administrators alongside their email and current status or active scopes, with a toggle to issue a fresh temporary password if pending activation or keep existing active credentials.
- Completion screen displays one-time copyable temporary password, expiration timestamp, and instructions for onboarding.

3.3 Command Palette (CommandPalette) & Role Tutorial (RoleTutorialModal)
- Command Palette (Cmd/Ctrl+K): Shows role-specific Quick Destinations when empty and queries /api/search live across enterprises, brands, listings, branches, documents, and administrators with keyboard arrow navigation and Enter selection.
- Role Tutorial Modal: Interactive multi-step onboarding tour tailored to the user's current role, persisted via POST /api/account/tutorial.

================================================================================
4. AUTHENTICATION, SESSIONS, ONBOARDING & DEMO SWITCHING
================================================================================

4.1 Auth Screens (AuthScreens)
- Standard Sign In: Email and password form. If an account is in pending_activation state and the user logs in with their one-time temporary password, the backend detects requiresOnboarding and seamlessly transitions into the First-Login Onboarding wizard.
- First-Login Onboarding Wizard (5 steps):
  1. Validate Email & One-Time Temporary Password (/auth/first-login/validate).
  2. Set Personal Password (minimum complexity enforced, confirmation match, live visibility toggle) + Optional MFA enable toggle (/auth/first-login/complete).
  3. Complete & Auto-Sign In: Stores Bearer token, upgrades user account from pending_activation to active, revokes used temporary credential, navigates to the role's landing route, and triggers role tutorial modal.
- Forgot / Reset Password Flow: Request time-limited password reset token (/auth/forgot-password) and complete reset (/auth/reset-password).
- Built-In Role Switcher Drawer & Auth Launcher: Switch instantaneously between any custom created account or the 5 built-in demo personas (Super Admin Elena Tesfaye, MIDROC Head Office Admin Dawit Bekele, Sheraton Brand Admin Hanna Girma, Haile Resort Admin Solomon Tadesse, Stagioni Venue Manager Marco Bellini).

4.2 Persistent Long-Lived Sessions & Inactivity Policy
- Tokens are stored client-side in localStorage (meridian_session_token) and validated via GET /auth/me on application boot before falling back to the demo Super Admin session.
- Session inactivity policy enforces a minimum of 7 days (10,080 minutes) and defaults to 30 days (43,200 minutes / 1 month), configurable in Security Center up to 90 days (129,600 minutes).
- Every authenticated API call via requireAuth performs sliding expiration renewal on user_sessions (last_seen_at and expires_at extended by getSessionInactivityMs()).
- Each user session also stores active_assignment_id so switching between brands, branches, or businesses persists across page refreshes.

4.3 Multi-Brand / Multi-Branch / Multi-Business Manager Switching
- One administrator/manager can hold multiple active role assignments simultaneously (for example: Brand Admin for Brand A and Brand B, Branch Manager for Branch 1 and Branch 2, or both Brand Admin and Business/Venue Manager).
- In Administrators, Head Office or Super Admin can click "Assign Another Brand / Branch / Business" from any user row action menu or Profile & Scope modal to grant an additional role assignment across any accessible Brand, Branch, Owned Business, or Enterprise Head Office.
- Switching operations via the top header dropdown calls POST /api/auth/switch-assignment, updates session active_assignment_id, reloads user.primaryAssignment, refreshes permissions/sidebar/breadcrumbs, and opens that target operation.

================================================================================
5. SUPER ADMIN WORKSPACE (/platform/*)
================================================================================

5.1 Platform Dashboard (/platform/dashboard — SuperAdminDashboard)
- Header Actions: Toggle between "Start clean (0 demo data)" (/demo/clear) and "Load full demo data" (/demo/reset), plus primary "Create enterprise" button.
- Top KPI Strip (5 clickable cards): Active enterprises (with total listings count), Active primary brands (with total registered count), Pending invitations, Pending linking requests, and Suspended enterprises (highlighted red when > 0).
- Operational Attention Panel:
  - Header shows title, live total attention count badge, last-updated timestamp, and "See all" button.
  - Preview displays suspended enterprises, capacity ceiling alerts (>= 75% used), and non-active subscription issues, plus a footer "See all operational attention" link taking the user to /platform/attention.
- Enterprise Distribution Donut Chart (PieChart) + breakdown links: Holding Groups vs. Single Enterprises.
- Subscription Plan Breakdown Bar Chart (BarChart): Active plans count and annual revenue.
- Recent Platform Activity / Audit Changes Table: Shows latest audit logs with actor, action, resource, date, and result status.

5.2 Full Operational Attention Queue (/platform/attention — OperationalAttentionPage)
- Summary Strip: Total Operations Flagged, Critical Issues, Capacity & Status Warnings, Pending Reviews & Unassigned.
- Category Filter Tabs (only showing populated categories plus All): Suspensions, Capacity, Billing, Unassigned Roles, Brand Designs, Linking Requests, Invitations, Branches & Venues.
- Toolbar: Search input, Severity filter (All, Critical, Warning, Pending Review), Enterprise Type selector (All Enterprise Types, Holding Groups, Single Enterprises), plus "Clear all unassigned (N)" and "Refresh Queue" buttons.
- Actionable Queue Rows: Severity badge, category pill, enterprise type label, timestamp, title, description, status indicator, per-item Clear button on unassigned alerts, and direct resolution button routing straight to the relevant screen.

5.3 Enterprise Directory (/platform/enterprises — EnterpriseDirectoryPage)
- Supports direct filtered views via tabs/routes: All Enterprises, Holding Groups (/platform/enterprises/holding-groups), and Single Enterprises (/platform/enterprises/single-enterprises).
- Summary cards and search/status/industry/subscription/city filters.
- Enterprise Table: Shows enterprise code, display/legal name, structure badge (Holding Group vs. Single Enterprise), primary industry & subcategory, Head Office Admin status (shows "Unassigned" warning pill if no Head Office Admin is assigned yet), brand/branch capacity usage bar, subscription status, operational status, and ActionMenu (View Enterprise Workspace, Open Head Office, Assign Admin if unassigned, Suspend / Restore / Archive).

5.4 Full-Page Create Enterprise Wizard (/platform/enterprises/new — CreateEnterprisePage)
7-step full-page creation wizard with clickable completed progress steps and editable Final Review:
- Step 1 (Structure): Choose Holding Group (multi-brand parent) or Single Enterprise (one primary brand with regional branches) and select Legal Entity Type (e.g., Holding Group, PLC, Share Company, LLC, Joint Venture).
- Step 2 (Profile, Logo & Social Links): Legal name, display name, drag-and-drop/file-upload enterprise logo (PNG/JPG/WebP/GIF with preview), LocationPickerWithMap (country, city, physical address, relative location, and interactive area map lat/lng), website, contact email, contact phone, description, and collapsible social media links (LinkedIn, Instagram, Facebook, X, TikTok, YouTube).
- Step 3 (Capacity): Set maxBrands (for Holding Group) or maxBranches (for Single Enterprise).
- Step 4 (Subscription Plan & Billing): Pick plan tier (Enterprise Growth, Multi-Branch Scale, Holding Sovereign) and billing cycle (Annual / Monthly).
- Step 5 (Initial Draft Brands): For Holding Group, add 1+ initial brands (name, industry, category, subcategory, description); for Single Enterprise, configure the single primary brand.
- Step 6 (Head Office, Optional Admin & Master Contract v1):
  - Head Office Name.
  - Checkbox toggle "Assign a Head Office Administrator now" (OFF by default — when unchecked, enterprise is created cleanly with no Head Office Admin assigned yet, so Super Admin can later open Head Office and assign admins to specific brands or assign from Administrators). When checked, shows fields for Head Office Admin full name, email, and generated temporary password.
  - Upload Version 1 Master Enterprise Contract (drag-and-drop or file picker for PDF/DOC/image metadata, effective date, expiry date, and notes).
- Step 7 (Editable Final Review & Completion): Every section has an "Edit" link that jumps directly back to that step and returns to Review. Completion card shows created enterprise ID, Version 1 contract stored, and either one-time temporary password (if admin was assigned) or confirmation that Head Office Admin was left unassigned, with buttons to Open Head Office or view Enterprise Workspace.

5.5 Enterprise Detail Workspace (/platform/enterprises/:id — EnterpriseDetailWorkspace)
- Displays enterprise header with logo, code, type badge, status, "Open Head Office" primary button (links directly into /enterprise/:id/dashboard so Super Admin can configure brands or assign brand/enterprise admins when Head Office opens), Suspend/Restore/Archive actions, and "Assign Head Office Admin" trigger if unassigned.
- Tabs for Overview (summary, LocationPickerWithMap editing, capacity bars), Brands & Branches (with per-brand/per-branch Assign Admin/Manager triggers when unassigned), Administrators, Contracts & Documents, Subscription, and Audit History.

5.6 Industries & Business Categories (/platform/industries, /platform/industries/new, /platform/categories)
- 11 seeded industry classifications (Financial Services, Telecommunications, Real Estate & Construction, Hospitality & Tourism, Food, Beverage & Dining, Healthcare & Wellness, Retail & Consumer Goods, Education & Training, Transport & Logistics, Manufacturing & Industrial, Corporate & Professional Services), each with subcategories.
- Industries Directory displays cross-enterprise metrics, industry filter drilldown, inline editing, and archive/restore.
- Full-page Add Industry Wizard (/platform/industries/new): Name, description, dynamic subcategory manager with smart sector recommendations (getRecommendedSubcategories), editable review, and creation.
- Business Categories (/platform/categories): Reusable operational modules and sector subcategories governing configurable capabilities across brands, branches, and venues.

5.7 Subscriptions & Billing (/platform/subscriptions — SubscriptionsFeature)
- Platform-wide subscription oversight with KPI strip (Annual Contracted Value, Active Plans, Renewal Attention, Enterprises Covered), Enterprise Type selector (All Enterprise Types, Holding Groups, Single Enterprises), plan/status filters, plan tier editing modal (upgrade/downgrade plan, update max brand/branch entitlements, change status or billing cycle, record renewal).

5.8 Documents & Contracts Vault (/platform/documents and /enterprise/:id/documents — DocumentsFeature & DocumentUploadPage)
- Versioned contract & compliance document repository with contract_group_id chaining (Version 1, Version 2 renewals marking prior version superseded), Enterprise Type selector (All Enterprise Types, Holding Groups, Single Enterprises), status filters (active, draft, expiring_soon, superseded, archived), category tabs (Master Contracts, Licenses, Compliance, Brand Assets), contract renewal modal, archive control, and full-page Upload Contract wizard (/documents/new).

5.9 Listings, Public Listings & Linking Requests (/platform/linking-requests — PlatformLinkingRequestsPage)
- Three tabs: Linking Requests (pending/approved/declined/unlinked partner requests with LinkingReviewModal), Owned & Partner Listings (full directory across enterprises), and Brand Public Listings (all published/draft brand showcase pages).
- Includes Enterprise Type selector (All Enterprise Types, Holding Groups, Single Enterprises) filtering all three views.

5.10 Brand Design Approval Queue (/platform/brand-designs — SuperAdminBrandDesignsPage)
- Super Admin oversight across all customer-facing brand designs created by Head Offices.
- Filters: Status (Pending Approval, Approved, Declined, Draft, All), Enterprise Type selector (All Enterprise Types, Holding Groups, Single Enterprises), and Search.
- Review Card & Live Preview Modal: Shows design version badge (v1, v2, etc.), submitting Head Office user & enterprise, live rendered BrandDesignPreviewCanvas preview, and Super Admin Accept or Decline decision actions (Decline requires a written reason sent back to Head Office via notification and activity log; Accept marks the design approved).

5.11 Administrators & Unassigned Queue (/platform/administrators, /enterprise/:id/administrators, /brand/:id/administrators, /administrators/new)
- Compact metrics strip (Total, Active, Pending Activation, Suspended).
- Unassigned Roles & Workspaces panel (when user has user.assign_role):
  - Aggregates unassigned Enterprises (Head Office), Brands, Branches, and Owned Businesses in priority order.
  - Displays top 5 prioritized unassigned items cleanly with category counts summary, per-row Assign button (opens AssignManagerModal) and Clear (X) dismissal button, plus "Clear unassigned" and "See all (N)" buttons.
  - See All Unassigned Modal: Category filter tabs (All, Head Offices, Brands, Branches, Businesses), search input, Clear Shown / Clear All action, and Restore Cleared link when items are dismissed.
- Administrators Directory Table: Search bar, Enterprise Type filter (All Enterprise Types, Holding Groups, Single Enterprises, Platform-Wide), status filter pills (All, Active, Pending Activation, Suspended), and ActionMenu per administrator: View Profile & Scope, Assign Another Brand / Branch / Business (opens modal to grant additional brand_admin, branch_manager, listing_manager, or head office assignment), Regenerate Temporary Password (for pending accounts), Revoke Scope Access, and Suspend / Restore Account.
- Full-page Invite Administrator Wizard (/administrators/new): 4-step wizard (Identity, Role, Authorized Scope with Enterprise Type filter + Temporary Password + Expiry Window, Editable Final Review) issuing a one-time temporary credential.

5.12 Governance: Audit Logs & Security Center (/platform/audit-logs, /platform/security)
- Immutable Global Audit Logs: Search, action filter, result filter (success/denied/failure), before/after JSON inspection drawer, and CSV report export.
- Security Center: Configure Platform Session Inactivity Window (7 days, 14 days, 30 days default, 60 days, 90 days) via PATCH /platform/settings, plus active session controls and security posture summary.

================================================================================
6. HOLDING GROUP HEAD OFFICE WORKSPACE (/enterprise/:id/* — MidrocHeadOfficeFeature)
================================================================================

Used by Holding Group Head Office Admins (e.g. MIDROC Head Office) and Super Admins drilling into a Holding Group:
- Dashboard (/enterprise/:id/dashboard):
  - Executive KPI cards (Primary Brands, Owned Brands, Linked Partners, Unassigned Alerts / Pending Invites).
  - Requires Attention queue surfacing: Unassigned Head Office Admin (if deferred during creation), unassigned Brand Admins, draft brands awaiting activation, pending partner linking requests, and pending admin invitations.
  - Quick buttons to Create Primary Brand, Open Design Builder, or View Brands.
- Brands Management (/enterprise/:id/brands):
  - Table/grid of all Primary Brands under the holding group showing Brand Admin status (with direct "Assign Brand Admin" button when unassigned), public listing status, design version/status badge, owned venues count, linked businesses count, and two primary actions per brand: "Public Listing" (opens existing showcase or creates new public listing) and workspace drilldown.
  - Create Primary Brand modal includes LocationPickerWithMap support.
- Owned Brands & Venues (/enterprise/:id/listings):
  - Lists owned brand properties/venues with "Create owned brand" modal (using LocationPickerWithMap) and per-brand "Public Listing" navigation button alongside it.
- Linked Businesses (/enterprise/:id/linked-businesses):
  - Active independent partner relationships + incoming Linking Requests with LinkingReviewModal (choose which requested permissions and relationship visibility terms to approve or decline with reason, preserving independent business ownership).
- Enterprise Reports, Administrators, Documents, Activity Log: Scoped views matching enterprise_id.

================================================================================
7. HEAD OFFICE DRAG-AND-DROP BRAND DESIGN BUILDER (/enterprise/:id/design-builder — BrandDesignStudioFeature)
================================================================================

Exclusive creation and publishing capability for Head Office Admins (and Super Admin). Assigned Brand Admins do NOT have builder/edit/publish tools.
- Step 1: Select Brand dropdown (choose any brand within the enterprise). Displays brand details, public listing data, owned venues/branches, and approved linked businesses loaded from GET /brands/:brandId/designs.
- Step 2: Select Template Design (when starting a new design):
  - Three pre-populated templates (Editorial Luxury Showcase, Modern Hospitality Hub, Executive Directory & Services) automatically hydrated with previously entered brand name, tagline, description, address, relative location, opening hours, amenities, featured services, media gallery, owned venues/branches, and linked businesses.
- Step 3: Drag-and-Drop Builder & Inspector:
  - Left Palette: Add/toggle any of the 10 section block types (Hero Showcase, About & Story, Featured Services, Linked Businesses, Owned Venues / Branches, Opening Hours, Location & Directions, Amenities & Perks, Media Gallery, Contact & Social), choose layout style (Editorial, Modern, Executive), accent color, and linked business visibility toggle.
  - Center Canvas: Reorderable drag-and-drop list of active blocks with drag handles, move up/down buttons, visibility toggle, and click-to-inspect selection, plus toggle between Builder mode and Full Live View mode (BrandDesignPreviewCanvas).
  - Right Inspector: Edit selected block title, subtitle, copy content, card variant (Editorial, Card, Split, Minimal), highlight color, and select/filter which linked businesses appear in the Linked Businesses block.
- Versioning & Super Admin Approval Workflow:
  - Saving a Draft (v1) and clicking "Submit for Super Admin Approval" sets status to pending_approval.
  - If Super Admin declines with a reason, Head Office sees the decline reason banner cleanly in the studio, fixes sections/blocks, and resubmits for approval.
  - Once Super Admin approves (status = approved), Head Office can view the live customer-facing design. Any edit, addition, or removal of sections on an already approved design automatically forks a new **Version 2 (v2)** draft on the backend (parent_design_id linking back to v1) which requires fresh Super Admin approval before replacing the approved version.
- Brand Admin Change Requests Panel: Displays incoming change requests submitted by the Brand Admin with "Mark Resolved" / "Dismiss" actions and resolution notes.

================================================================================
8. BRAND ADMIN WORKSPACE (/brand/:id/* & Public Listing & Read-Only Design)
================================================================================

8.1 Brand Workspace (/brand/:id/* — SheratonBrandFeature)
- Dashboard (/brand/:id/dashboard): Portfolio metrics, Pending Linking Requests, Brand Overview cover, and quick actions including "Public Listing" (creates or opens public listing) and "Create owned brand".
- Brand Profile (/brand/:id/profile): Editable brand name, category, website, email, phone, and description.
- Owned Brands (/brand/:id/listings): Manage owned venues/spas/clubs (e.g. Aqua Spa & Wellness Club), create owned brand via modal with LocationPickerWithMap, plus "Public Listing" button right next to "Create owned brand".
- Linked Businesses (/brand/:id/linked-businesses): Review incoming independent business linking requests or unlink approved partners with audit reason.
- Reports, Listing Managers, Activity Log.

8.2 Brand Public Listing Creation & Showcase (/brand/:id/public-listing/* — BrandPublicListingFeature)
- Smart navigation: If a brand does not yet have a public listing, the "Public Listing" button routes to /brand/:id/public-listing/new (full-page wizard, NOT a modal); if one exists, it routes to /brand/:id/public-listing (full-page showcase with Edit button).
- 7-Step Full-Page Creation / Edit Wizard (CreatePublicListingPage):
  1. Basic Information & Precise Location: Title, tagline, category, description, contact email, phone, website, and LocationPickerWithMap (instant auto-suggest, relative location, interactive area map coordinates).
  2. Social Media Channels: Instagram, Facebook, LinkedIn, X, TikTok, YouTube, Website links.
  3. Assign Brand Manager: Choose Existing Admin, Create New Manager with auto-generated one-time temporary password (shown cleanly on save), or Assign Later.
  4. Opening / Closing Hours: 7-day interactive Monday–Sunday schedule with open toggle, openTime/closeTime pickers, per-day notes, plus quick presets (Standard 09:00-18:00, Hospitality 07:00-23:00, 24/7).
  5. Amenities, Services & Featured Services: Toggleable amenities checklist + custom amenity creator, and dynamic Featured Services list (title, description, price label, badge).
  6. Images & Media: Cover image uploader/URL, multi-image gallery manager, and video showcase URL.
  7. Review & Publish: Editable review card per section with Save Draft or Publish Public Listing actions.
- Dedicated Showcase Page (BrandPublicListingPage): Full-page public-style profile showing hero cover, tagline, location + relative directions + coordinates preview, featured services grid, amenities chips, opening/closing hours table, media gallery, social channels, assigned Brand Manager badge, and Edit Public Listing button.

8.3 Brand Admin Customer-Facing Design View (/brand/:id/design — BrandAdminDesignViewPage)
- Strictly read-only view for Brand Admins: renders the active BrandDesignPreviewCanvas (showing version, approval status, and linked businesses), explicitly hides builder, editing, and publishing controls, and provides a "Request Design Changes" modal/panel allowing the Brand Admin to send subject, target section, and detailed change request directly to Head Office (POST /brands/:brandId/design-change-requests).

================================================================================
9. SINGLE ENTERPRISE & BRANCHES WORKSPACE (/enterprise/:id/* — HaileResortFeature)
================================================================================

Used by Single Enterprise Head Office Admins (e.g. Haile Resort) and Branch Managers:
- Dashboard (/enterprise/:id/dashboard): Cover banner, Active Branches count, Remaining Branch Capacity, Pending Invitations, Average Occupancy, Branch Revenue Comparison horizontal BarChart (USD thousands), and Location Overview list (clicking any branch opens its full page).
- Primary Brand Overview & Profile (/enterprise/:id/brand-overview, /brand-profile): Configure the single primary brand details and navigate to Design Builder.
- Branches Table (/enterprise/:id/branches): Shows branch name, city/country, Headquarters crown indicator, Branch Manager (with inline "Assign Manager" action if unassigned), status, last updated, and ActionMenu. Clicking any row opens the dedicated full-page Branch Details screen.
- Full-Page Create Branch Wizard (/enterprise/:id/branches/new — CreateBranchPage):
  4-step full-page wizard: Location & Map (LocationPickerWithMap), Manager & Contact, Headquarters Designation & Room Inventory & Services checklist, and Editable Final Review.
- Full-Page Branch Details (/enterprise/:id/branches/:branchId — BranchDetailPage):
  Replaced modal with a dedicated multi-tab branch page containing:
  - Back to Branches link + quick "Switch Branch" dropdown selector in the header + Designate Headquarters / Suspend or Restore Branch actions.
  - Branch header card (enterprise name, city/country, HQ crown badge, physical address, relative location, status).
  - 5 Tabs:
    1. Overview (branch KPIs: monthly revenue, occupancy rate, room inventory, assigned manager, and physical + relative location details).
    2. Profile & Map Location (editable name, contact email/phone, room inventory, and interactive LocationPickerWithMap).
    3. Branch Manager (view current assigned manager or open AssignManagerModal with temporary password).
    4. Services & Amenities (toggle enabled operational modules like Rooms & Suites, Lakefront Dining, Conference Halls, Spa & Wellness, Airport Shuttle, Pool & Fitness Club).
    5. Activity (branch-scoped audit & activity feed).
- Headquarters Management (/enterprise/:id/headquarters) & Services (/enterprise/:id/services) & Reports (/enterprise/:id/reports).

================================================================================
10. INDEPENDENT VENUE / BUSINESS WORKSPACE (/listing/:id/* — StagioniWorkspaceFeature)
================================================================================

Operated by Listing / Venue Managers (example seeded venue: Stagioni Restaurant) preserving full operational independence even when linked to a holding brand:
- Dashboard (/listing/:id/dashboard): Daily service overview, covers/reservations metrics, linked brand relationship status banner (view/request link without giving parent brands write access over menus or bookings), and quick actions.
- Restaurant / Venue Profile (/listing/:id/profile): Editable venue details upgraded with LocationPickerWithMap (location, relative directions, and interactive map coordinates).
- Menu Management (/listing/:id/menu): Multi-menu tabs (Main, Lunch, Seasonal, Drinks, Tasting), menu creation/editing/duplication/deletion, category filtering, and full CRUD over menu items (name, description, price ETB/USD, availability toggle, dietary tags).
- Reservations (/listing/:id/reservations): Guest booking management with party size, time slot, table assignment, status updates (confirmed, seated, completed, cancelled, no_show), and new reservation creation.
- Operating Hours (/listing/:id/hours): Day-by-day service block editor via PATCH /operating-hours/:hourId.
- Performance (/listing/:id/performance): Revenue and cover analytics visualizations.

================================================================================
11. ACCOUNT SETTINGS, PERSONALIZATION & HELP CENTER (/account/*)
================================================================================

Accessible across all authenticated roles via the Profile menu and sidebar Account/System links:

11.1 Account Settings (/account/profile, security, appearance, notifications, preferences — AccountSettingsPage)
Five dedicated tabs:
1. Profile: Edit full name, phone, and job title via PATCH /account/profile, plus inspect active scoped role assignments.
2. Security: Change account password (POST /account/change-password with current password verification), inspect active browser sessions via GET /account/sessions (device label, IP address, last seen, expiry), and revoke other sessions (POST /account/sessions/revoke-others).
3. Appearance: Select Theme Mode (Light, Dark, System), choose from 6 calibrated Accent Palettes (Terracotta, Emerald, Cobalt, Burgundy, Amber Gold, Slate Graphite), and choose from 4 Typography Pairings (Editorial Classic, Executive Modern, Architectural Minimal, Contemporary Sans).
4. Notifications: Toggle category preferences for Email delivery, Security alerts, Operational notices, and Role Assignments.
5. Preferences & Workspace Data: Configure Language, Timezone (default Africa/Addis_Ababa EAT), Date Format, Number Format, and Workspace Data Mode controls (Clear Demo Data to 0 or Load Full Demo Dataset).

11.2 Help & Documentation (/account/help — HelpDocumentationPage)
Provides role-scoped architectural guidance, onboarding/tutorial launcher, Command Palette shortcut reference (Cmd/Ctrl+K), and workspace reset/clean-slate tools.

================================================================================
12. DATABASE SCHEMA & SEED DATA MODEL (SQLite — server/db.ts)
================================================================================

Core tables:
- users, role_assignments, temporary_credentials, password_reset_tokens, user_sessions (includes active_assignment_id)
- industries, industry_subcategories
- subscription_plans, enterprises (includes logo_url, legal_entity_type, social_links_json, relative_location, latitude, longitude), subscriptions
- brands (includes subcategory_id, assigned_admin_id)
- listings (includes owner_type owned vs. independent, independent_owner_name, manager_id, relative_location, latitude, longitude), listing_relationships, linking_requests
- branches (includes is_headquarters, manager_id, enabled_services_json, room_count, occupancy_rate, monthly_revenue, relative_location, latitude, longitude)
- brand_public_listings, brand_designs, brand_design_change_requests
- unassigned_dismissals (persists cleared/dismissed unassigned scope alerts)
- documents (includes contract_group_id, version), audit_logs, activity_logs, notifications, tutorial_progress, email_outbox, idempotency_keys, platform_settings
- menus, menu_categories, menu_items, reservations, operating_hours

Default Governance Seeded Settings:
- Session timeout default: 43,200 minutes (30 days), enforced minimum 10,080 minutes (7 days).
- Sample entities (when full demo mode is active): 16 enterprises across Holding Groups and Single Enterprises (led by MIDROC Holding Group and Haile Resort), 25 primary brands, 35 venues/branches, 11 industries with subcategories, 3 subscription plans, seeded Stagioni Restaurant menus and bookings, Sheraton public listing (pub-sheraton), and approved v1 Sheraton customer design (bdes-sheraton-v1).
- Clean mode (/api/demo/clear) truncates demo records while preserving subscription plans, industry classifications, and the Super Admin account so everything can be built from scratch.

================================================================================
13. ROLE-BASED ACCESS CONTROL (RBAC) & DATA ISOLATION INVARIANTS
================================================================================

1. Super Admin (super_admin): Platform-wide read/write authority across enterprises, industries, subscriptions, documents, audit logs, security settings, brand design approvals, and administrator assignments. Can drill into any Enterprise Head Office workspace.
2. Holding Group Head Office Admin (enterprise_head_office_admin, holding_group): Scoped strictly to their assigned enterprise_id; manages enterprise brands, owned brands, partner linking request decisions, documents, administrators, and the Drag-and-Drop Brand Design Builder.
3. Single Enterprise Head Office Admin (enterprise_head_office_admin, single_enterprise): Scoped strictly to their assigned enterprise_id; manages the single primary brand, branches, headquarters designation, services, administrators, documents, and Brand Design Builder.
4. Brand Admin (brand_admin): Scoped strictly to assigned brand_id(s); manages brand profile, owned brand listings, Brand Public Listings, linking request reviews, and listing managers. Has read-only visibility into Customer-Facing Brand Designs and can submit Change Requests to Head Office (cannot edit or publish designs).
5. Branch Manager (branch_manager): Scoped strictly to assigned enterprise/branch(es); operates assigned branch overview, profile/map coordinates, services, and reports. When assigned multiple branches or brands, switches active operation via the top switcher dropdown.
6. Venue / Listing Manager (listing_manager): Scoped strictly to assigned listing_id(s); manages independent or owned venue menus, reservations, operating hours, and profile. Linked parent brands cannot mutate independent venue menus or reservations (canMutateListing enforces owner_type === 'owned' or explicit listing manager ownership).
