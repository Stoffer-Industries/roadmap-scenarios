# Roadmap Scenarios - Product Specification

A roadmapping tool with scenario management, featuring drag-and-drop scheduling across squad lanes and git-branch-style scenario comparison.

## Sprint Model

- 1 sprint = 2 weeks
- 4 sprints = 1 month
- 12 sprints = 1 quarter
- **Timeline calendar math** (scroll position, month columns, release deploy dates in Overview and Release modal) lives in `@roadmap/shared` (`sprintCalendar.ts`): Jan 1 anchor year, 14 days per sprint for date→sprint index, 2 sprints per calendar month column (early = 1st, late = 15th)
- Feature sizes default to each feature’s global `costSprints`; non-default scenarios can override width on the roadmap via `costSprintsOverride` on placements
- Feature milestone defaults to each feature’s global `milestoneId`; non-default scenarios can override it per placement via `milestoneIdOverride` (null = inherit global milestone; stored sentinel `__no_milestone__` = explicitly no milestone in that scenario even when the feature has a global milestone)

---

## Core Features

### List View

Create and manage features with detailed metadata.

**Capabilities:**
- Add new features with title, description, project, milestone, and implementation cost (in sprints)
- **Allow completion during stabilization** checkbox (per scenario): when checked for the **selected scenario**, the feature may finish during the release stabilization window (after release start, on or before release end) and still count toward that release’s delivery; shown as a yellow roadmap signal header when scheduled there. For **placed** features the flag is stored on the scenario’s **placement**; for **unplaced** features on a branch scenario it is stored as a scenario-level override (same pattern as milestone). Unplacing a feature transfers the placement flag to that override (and clears a stale override when the placement flag was off). Auto-schedule carries each feature’s effective scenario flag onto the new placements. The default (baseline) scenario does not allow editing this flag at all — switch to a branch scenario to change it.
- Edit existing feature details
- View all features in a list format
- **Cost (Sprints)** reflects the **selected scenario**: if the feature has a placement on the roadmap for that scenario, the value matches calendar width (`costSprintsOverride` when set, otherwise the feature’s global cost); unplaced features show the global list default. Changing the scenario in the header updates this column (same placements query as Calendar View). The number is **red** when scenario cost is **greater** than the feature’s default, **green** when **less**, and neutral grey when **equal** to the default
- In List View edit modal, **Cost (Sprints)** is prefilled from the selected scenario’s effective placement size for placed features (same scenario-aware value shown in the Cost column)
- In List View / Calendar feature detail modal, **Cost (Sprints)** accepts free-form text while typing (including temporarily empty), then validates on save as an integer in the allowed range (1-24)
- Saving cost from List View or Calendar feature detail in a **non-default** scenario updates that scenario’s placement override for placed features (does not overwrite the global/default feature cost). If that new size would overlap a following feature in the same squad, the timeline is reflowed to push following features out (same non-overlap behavior as drag/resize). For unplaced features, cost edits update the global feature default.
- While the **default (baseline)** scenario is selected, **Cost (Sprints)** cannot be edited in the feature modal for features that **have a placement on the baseline** (roadmap width is per scenario; the app keeps an explicit list of such fields — today `costSprints` for placed features). Unplaced features on the baseline can still set the global default cost. Switch to a branch scenario to change calendar width for placed features.
- **Milestone** in the list and in feature modals follows the same pattern as cost for **placed** features: the **Milestone** column and modal show the **effective** milestone for the selected scenario (`milestoneIdOverride` on the placement when set, otherwise a scenario-level feature milestone override when present, otherwise the feature’s global milestone). Saving milestone from List View or Calendar detail in a **non-default** scenario updates the placement override for placed features and a scenario-level feature milestone override for unplaced features (not the global feature milestone). While the **default** scenario is selected, **Milestone** cannot be edited in the modal for features **placed on the baseline**; switch to a branch to set a per-scenario milestone.
- All newly created features start with an empty baseline milestone. When the **default** scenario is selected, the create-feature flow does not offer a milestone field so the shared baseline row stays unchanged at creation time. When a **non-default** scenario is selected, a newly created unplaced feature can keep a milestone that belongs only to that branch.
- Filtering the list by milestone when a scenario is selected matches the **effective** milestone for that scenario (not only the global `Feature.milestoneId`).
- Project and milestone columns use the same chip styling as elsewhere: project chips are filled with the project color; milestone chips use a white background, neutral grey border, and neutral grey text (milestones have no color setting)
- View each feature's date added in the list
- Filter and organize features by project or milestone
- Sort features by column (Title, Project, Milestone, Cost, Date Added) in ascending or descending order via column headers
- Resize list columns by dragging the header separators

**Usage:**
1. Go to the List View
2. Click "Add Feature"
3. Fill in the details (title, description, project, milestone, cost)

---

### Calendar View

Visual roadmap with squad lanes and drag-and-drop scheduling.

**Capabilities:**
- 6 squad lanes for parallel work streams
- Feature cards show project and milestone chips (filled project color; milestone with white background, neutral grey border, and neutral grey text) consistent with List View and Quarterly Overview; chips stay on a **single bottom row** (no wrapping to a second chip row), **size to their label** (they do not stretch to fill the tile), and when the **combined** project + milestone row is too wide for the card they switch together to **initials** (e.g. “User Management” → `UM`), using the first letter of each word (split on spaces and common separators); single-word names use the first letter only (e.g. “Launch” → `L`). Abbreviation is driven by row overflow, not per-chip flex shrinking, so labels use full text whenever the row fits. Feature titles use up to **two lines** with wrapping when needed (month, quarter zoom, and unplaced sidebar cards)
- Click a placed or unplaced feature card to open the feature detail modal when a **non-default** scenario is selected (same as editing a feature in List View); with the **default** (baseline) scenario selected, clicks do not open the modal so the read-only schedule cannot be used as an edit entry point
- In that non-default scenario detail modal, **Cost (Sprints)** is prefilled from the selected scenario’s effective placement size (`costSprintsOverride` when present, otherwise the feature default), so editing in branched scenarios reflects the scenario timeline; **Milestone** is prefilled the same way (`milestoneIdOverride` / sentinel vs global milestone)
- Drag-and-drop feature scheduling (disabled when the **default** scenario is selected; the UI indicates the default is read-only). The dashed blue preview and the committed start sprint both subtract the horizontal grab offset on the tile (in sprint units), so the underlay lines up with the drag overlay instead of always anchoring the tile’s left edge to the sprint column under the pointer. Grab offset is taken from the **rendered** card width and pointer position on pointer down (capture), so it stays correct for multi-sprint-wide tiles; the resize-only strip on the right edge is excluded from that measurement. The preview width uses the scenario placement’s effective duration (including per-scenario size override), not only the list default, so it stays correct when hovering **other** squad lanes. The dragged feature is shown only as the **DragOverlay** (pointer-following) card; the original tile is hidden during the drag so a second semi-transparent copy inside the scroll container does not appear and horizontal scrolling stays aligned with the cursor
- **Per-scenario sizing (non-default scenarios):** drag the **right edge** of a placed feature card to change its duration in sprints for the current scenario only; while dragging, the card width and a highlight ring update live to preview the new length; clearing back to the list’s cost removes the override; when a resize would overlap later features in the same squad, those features are offset right to preserve a non-overlapping timeline (matching drag/move insertion behavior); moving a card to another squad lane keeps that scenario-specific width (PATCH payload uses the latest placement from the query cache and the same override rule as resize)
- **Per-scenario release train:** release bars use the global release definition for name and color; drag the **left or right edge** of a release bar to set a scenario-specific start/end window (overrides the global train for that scenario on the calendar). Clicking a release opens the edit modal with that scenario’s effective sprint window and dates; on non-default scenarios, saving sprint changes updates the scenario override only (name and color remain global)
- Automatic feature shifting when inserting between existing features
- Unplaced features sidebar showing features not yet scheduled
- Drag features back to "Unplaced" to remove from schedule
- Toolbar project filters matching Quarterly Overview: colored project chips toggle roadmap visibility for both placed and unplaced features without changing underlying placements
- Right-aligned zoom controls (Month and Quarter views)
- Quarter headers include quarter and year labels (for example, `Q1 2026`) in all zoom levels
- A vertical **Now** cursor marks the current sprint across the calendar timeline: a red **Now** pill in the **quarter** header row (centered on the line, white text), with the line running downward through releases and squad lanes (not through month headers)
- **Milestone due dates (global):** optional per **project + milestone** due dates (configured in Settings → **Dates**) appear as vertical markers on the timeline (same sprint mapping as the Now line). The toolbar checkbox **Milestone due dates** toggles visibility; the choice is stored in the browser (`localStorage`). Markers respect **project filters** (hidden projects do not show their due-date lines). A **project + milestone** label row (concatenated names) sits under the month row; each pill uses the **project** color with white text. Labels are **centered** on their lines. Lines run **downward** from that row through the releases and squad lanes. Release bars, feature cards, and due-date lines share the same timeline `z-index` so horizontal scroll keeps them **under** the sticky squad/releases label columns. When labels would overlap horizontally, the milestone row **grows** and later markers stack on lower sub-rows
- **Behind schedule** (`late_vs_milestone_due`, Calendar): each **placed** feature with a configured **project + milestone** due date is compared to its **stabilization-aware projected delivery release** (same mapping as overview grouping). When that release’s **train end date** is **strictly after** the due date, the card shows a **red** signal header (short description + corner icon) while the card body keeps its native project color; hovering shows full detail. Features without a due date, without a placement, or whose projected delivery still meets the due date are not flagged. Features completing in the stabilization window of their delivery release with **Allow completion during stabilization** enabled show the yellow **Delivery after feature freeze** signal **instead** (not both)
- **Delivery after feature freeze** (`stabilization_delivery`): features with **Allow completion during stabilization** checked may finish after the release **start sprint** but on or before the release **end sprint** and still ship on that release (otherwise completion must be by the release start sprint). When a placed feature is scheduled in that stabilization window, the card shows a **yellow** signal header (short description + corner icon) while the card body keeps its native project color
- **Roadmap signals:** computed indicators (not stored) evaluated in `@roadmap/shared` — `late_vs_milestone_due` (critical / **red** header), `stabilization_delivery` (warning / **yellow** header), `maintenance_capacity_shortfall` (warning on quarter headers). Calendar feature cards and Overview milestone group cards share the same chrome: colored top bar, short message, and corner warning icon; the card body keeps its native project color. Dates in signal hover detail use **`d MMM yy`** (same as release end dates on the overview)
- The timeline shows about 56 two-week sprints from January 1 of the current calendar year (enough span for the sample seeded release train when the anchor year is 2026)
- The calendar scroll position defaults so the timeline is anchored roughly one month before today (when opening the view, switching scenario, or changing zoom), clamped so it does not scroll past the end of the timeline

**Zoom Levels:**
- **Month view**: Detailed view with 60px per sprint width, full feature details visible
- **Quarter view**: Compressed view with 20px per sprint width, compact feature display for seeing more of the timeline

**Usage:**
1. Go to the Calendar View
2. Drag features from the "Unplaced" sidebar
3. Drop them on a squad lane at the desired sprint
4. Features automatically shift when you insert between existing ones
5. Use zoom controls to switch between Month and Quarter views

---

### Quarterly Overview

Compare scenarios and see which features land in each quarter.

**Capabilities:**
- View features organized by project and milestone (for placed features, milestone membership uses the **effective** milestone for the selected scenario, including per-placement `milestoneIdOverride`)
- Each placed feature (and each milestone group) appears under **one** release column only: the **earliest** release it can deliver on, using the same stabilization-aware delivery mapping as the calendar (features with **Allow completion during stabilization** may count toward that release’s stabilization window)
- Quarter-by-quarter breakdown (Q1-Q4)
- Each release name is followed by its **end date** in grey italic, formatted as `(d MMM yy)` with spaces (aligned with the Calendar View timeline: 2 sprints per calendar month from 1 January of the current year; exclusive end sprint maps to early or mid-month)
- Visual indicators showing feature timing relative to baseline
- Project color coding for easy identification

**Milestone Card Design:**
- Each milestone card displays with two header chips:
  - **Project chip**: Project name on a filled background using the project color (same as project filters)
  - **Milestone chip**: Milestone name on a white background with a neutral grey border and neutral grey text
- **No milestone** (features that ship when ready, not tied to a milestone): the card shows only the **project** chip—no “No milestone” label and no rolled-up quarter badge on the card header. Every feature in that bucket is still listed below (same as milestone cards); per-feature quarter badges still appear when the selected scenario differs from the default and completion quarter drifts.
- Card background uses a lightened version of the project color
- Card border matches the project color
- The card height grows with the feature list
- **Behind-schedule warning** (`late_vs_milestone_due`, Overview): when a milestone group has a configured **project + milestone** due date, compare the bucket’s **latest** placed completion sprint to its projected **delivery release** for the slowest feature in the group (stabilization-aware, same mapping as overview grouping). When that release’s **last calendar day** (the end date shown in parentheses on the release header) is **strictly after** the due date, a **red** signal header (short description + corner icon) appears at the top of the milestone card; the card body keeps its project color. Hovering the message shows the full detail tooltip

**Scenario Comparison:**
The baseline is always the **default scenario** (shown as a read-only label, not a dropdown). When your selected scenario differs from the default, completion **quarter** differences vs that baseline are shown on milestone cards:
- Each **release** header line (name + end date) can show a **right-aligned** green/red badge for **week** drift vs the baseline: the delta is derived from the **end sprint** of that release in the selected scenario versus the default scenario (per-scenario release overrides from the calendar), expressed in **weeks** (1 sprint = 2 weeks). The badge shows a direction arrow and a value with a **`w`** suffix (for example `← 2w`). It is hidden when the release window matches the baseline or when viewing the default scenario
- On release/milestone cards, a green **+** icon replaces the usual bullet for a feature whose **effective milestone** in the selected scenario differs from the baseline (i.e. newly aligned to that milestone on the branch); the **•** bullet is used when milestone matches the baseline
- On the **first row** of each milestone card (project + milestone chips), a **right-aligned** green/red quarter badge uses the **same** mapping as feature rows (`quarterByReleaseOrSprint` on completion sprint). The numeric value uses a **`Q`** suffix (for example `← 1Q`). That badge is shown only for **milestone** buckets (not for no-milestone project cards) and only when the **same project + effective milestone bucket exists in both scenarios**; baseline vs current compares the latest completion sprint for that bucket in each scenario, so a milestone bucket newly introduced on the branch does **not** get a quarter badge just because its features completed elsewhere on the baseline
- Feature rows use the same quarter badge styling with a **`Q`** suffix when a placed feature’s completion quarter differs from the baseline
- **Green**: Feature completes in an earlier quarter than the default scenario (or release end is earlier in weeks)
- **Red**: Feature completes in a later quarter than the default scenario (or release end is later in weeks)

**Usage:**
1. Go to the Quarterly Overview
2. Confirm the baseline name (default scenario) in the header
3. Select another scenario in the header to compare; view quarter indicators on cards where placement differs

**Approve Scenario (Overview only):**
- On the Overview page, **Approve Scenario** replaces the scenario settings and create buttons for that route
- Opens a confirmation dialog: explains that the current scenario will become the new default (read-only) and lists **changes** in sections: **Earlier** / **Later** and **Placement changes**. The **Earlier** / **Later** columns are grouped by **Project** + **Milestone** chips (for **no-milestone** work, only the **project** chip—same as the overview). Each group renders its affected features underneath that header instead of repeating it multiple times. For **no-milestone** project groups, the list is filtered to **changes only**: **quarter drift**, a green **`+`** (newly placed on the branch), or a red **`-`** (removed from the branch); there is no rolled-up quarter badge on the group header for no-milestone buckets. A feature added to a milestone on the approved scenario appears under that milestone with a green `+`, including newly placed branch-only features; those grouped additions are **not duplicated** in **Placement changes**. For milestone changes, the approve dialog assigns the **entire milestone block** to **Earlier** or **Later** from milestone ordering (using the milestone list order), so one milestone bucket does not get split across both columns. When a milestone bucket itself has a quarter shift vs the previous default, that bucket-level diff also controls the column placement and the popup shows the full current bucket contents so milestone blocks like `Notifications / Beta` stay together. A feature is shown as removed from its previous milestone in **Later** with a red `-` only when it now has **no milestone** in the approved scenario; moving from one milestone to another does not also create a separate removal row. When a milestone bucket was delivered on the previous default but is **no longer delivered** in the approved scenario, its **Later** group shows a red `X` removal badge instead of a quarter timing badge, including cases where the bucket disappears because newly added or unscheduled work means that milestone is no longer fully delivered. Those removed feature rows do not show quarter badges. Features whose delivery quarter moved but stayed on the same milestone appear under that milestone with the usual quarter badge. **Milestone** group headers may also show the same overview-style quarter delta badge when that milestone/project bucket has a net quarter shift vs the previous default. Within each column, milestone groups are sorted by **current-scenario delivery order** rather than alphabetically. **Placement changes** still list newly placed / no longer placed features vs previous default when they are not already represented by the milestone-grouped sections
- The approve dialog resolves feature metadata from both the main feature list and the feature objects embedded on scenario placements, so newly placed branch features are still shown even if the placements query is fresher than the feature catalog query
- Optional **comments** and a JSON snapshot of **changes** (matching the approve dialog: added/removed, quarter deltas, and milestone deltas) are stored on each promotion for audit
- **Approve** runs the server promotion; **Cancel** closes without changes

**Sample seed data:** Three overview rows are preconfigured: `Release` (Launch milestone), `Pre-release` (Alpha/Beta), and `Other` (Post-Launch + No Milestone). Seeded features include Post-Launch work (for example, Advanced audit log, Partner webhooks) and uncategorized features with no milestone (for example, Spike: real-time sync, Tech debt burn-down) so the `Other` row can show both. The **Aggressive** sample scenario includes a **per-scenario release override** that pulls the **Edelweiss** train window **one sprint earlier** than the global catalog (baseline stays on the regular 4-sprint grid). **Spike: real-time sync** is scheduled earlier on **Aggressive** than on **Baseline** so that, under release-aware quarter mapping, its completion maps to an **earlier** overview quarter than the default scenario—making the green quarter badge visible when that branch is selected. Seed also upserts **Launch** milestone **per-project due dates** for every project: **User Management** is set **before** the earliest baseline Launch feature completes (~sprint 9); **Payments** is set to **end of August** (2026-08-31) so **Dahlia** is the latest train that still meets it; **Analytics** and **Notifications** are set **after** the Edelweiss train end (~1 Nov 2026) so Edelweiss still meets those dues. **Roadmap signal fixtures:** **Payments Launch** on Overview is late vs due on Baseline because projected delivery on **Freesia release** is after the Payments Launch due date (group latest completion driven by **Stabilization control**); on Calendar, **Subscription Management** and **Stabilization control** show **Behind schedule** with the same stabilization-aware projected delivery mapping (**Edelweiss** and **Freesia** respectively); **Subscription Management** clears on Aggressive; **In-app Notifications** has stabilization delivery enabled on its **baseline placement** (yellow only, not combined with behind-schedule); **Capacity Tight** triggers maintenance capacity warnings.

---

### Scenario Management

Create branched scenarios (like git) to explore different roadmap options.

**Capabilities:**
- Create new scenarios with custom names
- Rename scenarios from scenario settings (gear icon next to the scenario selector), except the **default** scenario (read-only)
- Branch from existing scenarios
- Duplicate the current scenario from Calendar View (copies placements—including per-scenario feature sizes and milestone overrides—scenario release windows, maintenance capacity, and project priority order; new name is "{name} Copy")
- Exactly one **default** scenario at a time; it is the canonical baseline and is **read-only** (no placement edits, auto-schedule, or metadata changes on API)
- **Promote** a non-default scenario to default from Quarterly Overview via **Approve Scenario** (previous default becomes a normal editable scenario)
- Compare the selected scenario against the default in Quarterly Overview
- Each scenario maintains independent feature placements

**Usage:**
1. Create a new scenario using the "+" button in the header (not shown on the Overview page)
2. On Calendar View, use the duplicate icon (between scenario settings and "+") to copy the selected scenario and switch to the copy
3. Make changes to the schedule in non-default scenarios; the default scenario cannot be edited on the calendar
4. On Quarterly Overview, use **Approve Scenario** when ready to make the current branch the new default (with confirmation and optional comments)

**Sample seed data:** A default **Baseline** scenario and a branched **Aggressive** scenario (earlier feature starts than baseline, including extra parallelism on Platform) are created on empty databases. The Aggressive branch also includes branch-only work such as `NewFeature`, which is placed only on that branch so approve-flow regressions can be exercised against seeded data.

---

## New Features

### Auto-Schedule

Automatically place all features on the roadmap using an intelligent scheduling algorithm.

**Capabilities:**
- One-click scheduling of all features across squads
- First Fit Decreasing bin-packing algorithm for optimal placement
- Respects project priority ordering (higher priority projects scheduled first)
- Supports maintenance sprint reservations
- Available when creating new scenarios or via scenario settings

**Project Priority Ordering:**
- Drag-and-drop interface to reorder projects by priority
- Higher priority projects are scheduled first, ensuring important work gets earlier slots
- All features within a project are scheduled before moving to the next project

**Usage:**
1. Click the "+" button to create a new scenario
2. Check "Auto-schedule features" option
3. Set maintenance capacity (optional)
4. Drag projects to set priority order
5. Click "Create & Schedule"

Alternatively, use scenario settings (gear icon) to re-run auto-schedule on an existing scenario.

---

### Maintenance Sprints

Reserve capacity for maintenance work by blocking sprints at the end of each quarter.

**Capabilities:**
- Configure total team maintenance capacity per quarter (in squad-sprints)
- Automatically distributes maintenance across all squads
- Maintenance windows are placed at the end of each quarter
- Features are scheduled around maintenance windows
- Features can span across maintenance periods (they just take longer)

**Configuration:**
- Set "Team Maintenance Capacity per Quarter" value (0-30 squad-sprints)
- Maintenance capacity inputs in scenario create/settings dialogs allow free-form typing (including clearing), then validate on action (Create, Save Settings, Re-run Auto-Schedule) as an integer in range 0-30
- System distributes evenly across squads (e.g., 8 sprints with 6 squads = 1-2 sprints per squad)
- Maintenance sprints are reserved at the end of each quarter

**Example:**
With 6 squads and 8 maintenance squad-sprints per quarter:
- Squads 1-2 reserve 2 maintenance sprints each
- Squads 3-6 reserve 1 maintenance sprint each
- Total: 8 squad-sprints reserved for maintenance

---

### Releases

Track release cycles and deployment windows on a dedicated lane in the Calendar View.

**Capabilities:**
- Dedicated "Releases" lane displayed above squad lanes in the Calendar View
- Create, edit, and delete release windows
- Define release start and end sprints
- Custom color coding for each release
- Visual timeline showing release windows alongside feature work
- Click on a release to edit its details

**Release Properties:**
- **Name**: Release identifier (e.g., "v2.0", "Q1 Release")
- **Start Sprint**: When the release cycle begins
- **End Sprint**: When the release is deployed
- **Color**: Visual identifier for the release

**Usage:**
1. Go to the Calendar View
2. Click the "+" button in the Releases lane (top row)
3. Enter release name, start/end sprints, and choose a color
4. Release windows appear as colored blocks on the timeline
5. Click any release to edit or delete it

**Sample seed data:** Fresh databases include a release every 4 sprints from sprint 0 through sprint 52 (14 windows), using flower-themed names (for example, `Aster release` and `Orchid release`) aligned to the four-sprints-per-release cadence.

**Visual Display:**
- Releases appear as colored bordered blocks spanning their sprint range
- Color-coded background with matching border
- Release name displayed centered within the block
- Hover tooltip shows full details including sprint range
- Dragging either side resize handle updates the release window live before saving on pointer release

---

### CSV Import

Multi-step wizard for importing features from CSV files.

**Import Workflow:**
1. **Upload CSV**: Select and upload a CSV file with feature data
2. **Map Fields**: Map CSV columns to feature fields with auto-detection
3. **Preview**: Review the import before committing
4. **Complete**: View import results showing success count and any errors

**Auto-Detection:**
The import wizard automatically detects common column names:
- `title`, `name`, `feature`, `feature name` → Title
- `description`, `desc`, `details` → Description
- `project`, `project name` → Project
- `milestone`, `milestone name`, `release` → Milestone
- `cost`, `sprints`, `cost sprints`, `effort`, `size` → Cost (sprints)

---

### Settings Management

Configure projects, milestones, and squads through a tabbed interface.

#### Projects Panel
- Create, edit, and delete projects
- Assign colors for visual identification
- Projects group related features together

#### Milestones Panel
- Create, edit, and delete milestones
- Milestones represent time-based release goals (name only; no color)

#### Dates Panel
- Create, edit, and delete **project + milestone** due dates (at most one date per pair; global, not per scenario)
- When creating a date, choose **project** and **milestone**, then set the **due date**
- **Jira link** field is shown as a disabled placeholder for a future integration (stored on the row in the database as `jiraUrl` but not editable in the UI yet)
- Due dates drive calendar timeline markers and behind-schedule warnings on Calendar and Overview (both use stabilization-aware projected delivery release train end vs due date)

#### Squads Panel
- Create, edit, and delete squads
- Configure the teams that can work on features
- Squads represent work capacity lanes in the calendar

---

## Data Model

| Entity | Description |
|--------|-------------|
| **Features** | Work items with title, description, project, milestone, and cost (sprints) |
| **Feature placements** | Per-scenario calendar position; may include `costSprintsOverride`, `milestoneIdOverride`, and `allowStabilizationDelivery` |
| **Scenario feature stabilization overrides** | Per-scenario `allowStabilizationDelivery` for unplaced features on branch scenarios |
| **Projects** | Groupings for features with a color for visual identification |
| **Milestones** | Named release goals (no color field in the UI) |
| **Project milestone due dates** | At most one calendar due date per **project + milestone**; optional `jiraUrl` for future Jira integration; managed in Settings → Dates; used for calendar markers only (not scenario variants) |
| **Squads** | The teams that can work on features (displayed as lanes) |
| **Scenarios** | Different roadmap configurations (like git branches) |
| **Scenario promotions** | Audit log when a scenario is approved as the new default: prior/new default ids, optional comments, and JSON snapshot of placement, quarter, and effective milestone changes vs the previous default (quarter deltas use the same release-window-aware logic as the Approve dialog and Quarterly Overview, implemented in shared package `@roadmap/shared`) |
| **Placements** | Where a feature is placed (squad + start sprint) within a scenario; optional `costSprintsOverride` for roadmap width in that scenario; optional `milestoneIdOverride` for placed-feature milestone in that scenario (see Sprint Model) |
| **Scenario feature milestone overrides** | Per-scenario milestone overrides for features even when they are unplaced; used by branch-only feature creation/editing without mutating the default baseline |
| **Releases** | Deployment windows with name, start/end sprints, and color |
| **Scenario release windows** | Optional per-scenario start/end overrides for each release on the calendar (global release row still defines name/color and modal edits) |

---

## Feature Details

### Feature Block Display

Features are displayed with contextual information based on view:

**Unplaced Sidebar:**
- Feature title (truncated if long)
- Sprint cost
- Project badge with color

**Calendar View (Month Zoom):**
- Feature title
- Project badge with color
- Milestone badge (if assigned)
- Colored border and background based on project

**Calendar View (Quarter Zoom):**
- Compact feature title (up to 3 lines)
- Colored border and background based on project
- Tooltip with full details on hover

---

## Navigation

The application provides five main views accessible from the header navigation:

1. **List** - Feature management and creation
2. **Calendar** - Visual roadmap with drag-and-drop scheduling
3. **Overview** - Quarterly view with scenario comparison
4. **Import** - CSV import wizard
5. **Settings** - Configuration for projects, milestones, and squads

The scenario selector in the header allows switching between scenarios across all views.

---

## Testing

### E2E Tests (Playwright)

End-to-end tests cover navigation, List View, Calendar View, Quarterly Overview, Scenario Management, Settings, and CSV Import.

**Run tests:**
```bash
npm run test:e2e
```

Tests use a fresh Docker Compose stack (ports 8010, 3002, 5433) each run, so your Tilt dev data stays untouched.

**See:** `e2e/README.md` for setup and `docs/e2e-test-cases.md` for test case definitions.

---

## Deployment

### Container Support

The application is containerized for deployment to Kubernetes or other container orchestration platforms.

**Docker Images:**
- **Frontend**: Nginx serving static React build (`Dockerfile.frontend`)
- **Backend**: Node.js Express API server (`Dockerfile.backend`)

### Helm Chart

Kubernetes deployments use the Helm chart at `helm/roadmap-scenarios/`.

**Build images** (`Dockerfile.frontend`, `Dockerfile.backend`), push to your registry, then set `frontend.image.repository` / `backend.image.repository` on install. Default values use local image names (`roadmap-scenarios-frontend`, `roadmap-scenarios-backend`) suitable for Tilt or clusters where you load images directly.

**Components:**
- Frontend deployment and service
- Backend deployment, service, and secrets
- PostgreSQL deployment, service, PVC, and secrets (optional)

**Key Configuration:**
- `frontend.image.repository` / `tag`: Frontend container image
- `backend.image.repository` / `tag`: Backend container image
- `postgres.enabled`: Enable/disable bundled PostgreSQL
- `backend.env.databaseUrl`: External database URL (when postgres.enabled=false)

### HTTP Basic Auth (Nginx)

Optional password protection at the nginx layer for public deployments. Protects both frontend and API.

**Capabilities:**
- HTTP Basic Auth prompt before any content is served
- Password validated server-side (never exposed to client)
- Protects frontend static files and `/api/` proxy
- Disabled when `NGINX_AUTH_USER` / `NGINX_AUTH_PASS` are not set

**Configuration:**
- **Helm**: Set `frontend.auth.enabled: true`, `username`, and `password` (or use `existingSecret` for production)
- **Health checks**: Use `/nginx-health` endpoint (unauthenticated, for k8s probes)

### Local Development

Local development uses Tilt with the Helm chart (values-local.yaml):
- Automatic image rebuilds on code changes
- Live deployment to local k8s cluster (e.g. Colima)
- Web UI for logs, status, and resource management
- Port forwarding: Frontend 8080, Backend 3001, PostgreSQL 5432
