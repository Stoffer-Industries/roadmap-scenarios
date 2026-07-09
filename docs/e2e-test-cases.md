# E2E Test Cases - Roadmap Scenarios

Playwright end-to-end test cases for the Roadmap Scenarios application.

**Implementation**: See `e2e/` folder and `e2e/README.md` for running tests.

---

## Prerequisites & Setup

- **Base URL**: `http://localhost:5173` (Vite dev) or `http://localhost:80` (Docker)
- **Backend**: Must be running on port 3001
- **Database**: PostgreSQL with migrations applied; optionally seeded
- **Test Data**: Tests should use a seeded database or create required data in `beforeEach`

---

## 1. Navigation & Layout

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| N1 | **App loads and redirects to List** | 1. Navigate to `/` | Redirects to `/list` |
| N2 | **Header displays app title** | 1. Load any page | "Roadmap Scenarios" visible in header |
| N3 | **All nav links are present** | 1. Load any page | List, Calendar, Overview, Import, Settings links visible |
| N4 | **Navigate to List** | 1. Click "List" nav link | URL is `/list`, List view content visible |
| N5 | **Navigate to Calendar** | 1. Click "Calendar" nav link | URL is `/calendar`, Calendar view content visible |
| N6 | **Navigate to Overview** | 1. Click "Overview" nav link | URL is `/overview`, Quarterly Overview visible |
| N7 | **Navigate to Import** | 1. Click "Import" nav link | URL is `/import`, Import wizard visible |
| N8 | **Navigate to Settings** | 1. Click "Settings" nav link | URL is `/settings`, Settings tabs visible |
| N9 | **Active nav link is highlighted** | 1. Navigate to Calendar | Calendar nav link has active styling |
| N10 | **Scenario selector visible** | 1. Load any page | Scenario dropdown visible in header |

---

## 2. List View

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| L1 | **List view loads** | 1. Navigate to `/list` | List view renders, "Add Feature" button visible |
| L2 | **Add Feature opens modal** | 1. Go to List, 2. Click "Add Feature" | Feature modal opens with title, description, project, milestone, cost fields |
| L3 | **Create feature (minimal)** | 1. Open Add Feature modal, 2. Enter title "Test Feature", 3. Submit | Feature appears in list, modal closes |
| L4 | **Create feature (full)** | 1. Open Add Feature modal, 2. Fill all fields (title, description, project, milestone, cost), 3. Submit | Feature appears with all details |
| L5 | **Cancel Add Feature** | 1. Open Add Feature modal, 2. Click Cancel | Modal closes, no new feature created |
| L6 | **Edit feature** | 1. Click existing feature in list, 2. Change title, 3. Save | Feature updates in list |
| L7 | **Filter by project** | 1. Select project filter (if available) | List shows only features for that project |
| L8 | **Empty state** | 1. Load app with no features | Empty state or "No features" message shown |
| L9 | **Sort by column** | 1. Click column header (Title, Project, Milestone, Cost), 2. Click again to toggle | List sorts ascending/descending, order changes |

---

## 3. Calendar View

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| C1 | **Calendar view loads** | 1. Navigate to `/calendar` | Calendar with squad lanes and timeline visible |
| C2 | **Unplaced sidebar visible** | 1. Go to Calendar with features | "Unplaced" sidebar shows unscheduled features |
| C3 | **Drag feature to lane** | 1. Drag feature from Unplaced, 2. Drop on squad lane | Feature appears on lane at drop position |
| C4 | **Zoom controls present** | 1. Go to Calendar | Month/Quarter zoom toggle or controls visible |
| C5 | **Switch to Quarter zoom** | 1. Click Quarter zoom | Timeline compresses, compact feature display |
| C6 | **Releases lane visible** | 1. Go to Calendar | Releases lane above squad lanes with add button |
| C7 | **Add release** | 1. Click "+" in Releases lane, 2. Enter name, start/end sprints, color, 3. Save | Release block appears on timeline |
| C8 | **Edit release** | 1. Click existing release, 2. Change details, 3. Save | Release updates |
| C9 | **Drag feature back to Unplaced** | 1. Drag scheduled feature to Unplaced area | Feature removed from schedule, appears in Unplaced |
| C10 | **Quarter headers include year** | 1. Go to Calendar in Month zoom, 2. Switch to Quarter zoom | Quarter row shows labels like `Q1 2026` (quarter + year) in both zoom levels |
| C11 | **Now cursor visible** | 1. Go to Calendar | Vertical red "current sprint" line (`calendar-now-cursor`) and centered "Now" label (`calendar-now-label`) in header row |
| C12 | **Default horizontal scroll** | 1. Install Playwright clock to a fixed date, 2. Load Calendar | Scroll container (`calendar-scroll`) is scrolled so ~one month before "today" aligns with the timeline anchor |
| C13 | **Now cursor position vs sprint** | 1. Fixed clock, 2. Load Calendar | Now label and line `left` match sprint column center (`currentSprint × sprintWidth + sprintWidth / 2`) for Month zoom |
| C14 | **Milestone due dates off by default** | 1. Load Calendar | Toggle unchecked; names row and vertical lines absent |
| C15 | **Milestone due dates toggle on** | 1. Fixed clock (2026), 2. Enable toggle | Seeded label (e.g. `User Management Launch`) and `milestone-due-date-line` visible at expected sprint center |
| C16 | **Milestone due dates toggle off** | 1. Enable then disable toggle | Names row and lines hidden again |
| C17 | **Late vs due highlighting changes between Baseline and Aggressive** | 1. Load Calendar on Baseline, 2. Enable milestone due dates, 3. Assert at least one red late feature card, 4. Switch to Aggressive | The red (late-vs-due) highlight on that feature disappears |
| C18 | **Stabilization delivery highlight** | 1. Load Calendar on Baseline | `In-app Notifications` shows yellow signal chrome (`data-signal-severity="warning"`); `Stabilization control` does not |
| C19 | **Maintenance capacity warning** | 1. Switch to Capacity Tight scenario on Calendar | `roadmap-signal-maintenance_capacity_shortfall` visible in quarter header |

---

## 4. Quarterly Overview

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| O1 | **Overview loads** | 1. Navigate to `/overview` | Quarterly breakdown (Q1–Q4) visible |
| O2 | **Milestone cards display** | 1. Go to Overview with features | Cards show project/milestone bubbles and features |
| O3 | **Baseline label** | 1. Go to Overview | `baseline-label` shows "Baseline:" and the default scenario name |
| O4 | **Approve button on overview** | 1. Go to Overview | `approve-scenario-btn` visible; disabled when the default scenario is selected |
| O5 | **Quarter comparison** | 1. Select a non-default scenario, 2. View milestone cards | Earlier/later quarter badges vs default where placements differ |
| O6 | **Behind-schedule group warning** | 1. Select Baseline on Overview | `overview-group-late-warning` and `roadmap-signal-late_vs_milestone_due` visible for late milestone bucket |

---

## 5. Scenario Management

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| S1 | **Default scenario selected** | 1. Load app with seeded data | A scenario is selected in dropdown |
| S2 | **Create scenario (simple)** | 1. Click "+" in scenario selector, 2. Enter name "Test Scenario", 3. Create | New scenario created and selected |
| S3 | **Create scenario with auto-schedule** | 1. Click "+", 2. Enter name, 3. Check "Auto-schedule features", 4. Create & Schedule | New scenario with features auto-placed |
| S4 | **Switch scenario** | 1. Open scenario dropdown, 2. Select different scenario | View updates to selected scenario's data |
| S5 | **Scenario settings** | 1. Select scenario, 2. Click gear icon | Settings modal opens with scenario name, maintenance capacity, project priorities |
| S6 | **Rename scenario in settings** | 1. Create a new scenario, 2. Open gear (Scenario settings), 3. Change scenario name, 4. Save Settings | Header scenario selector shows the new name |
| S7 | **Delete scenario** | 1. Open dropdown, 2. Click delete on non-default scenario, 3. Confirm | Scenario removed, app switches to another |
| S8 | **Delete confirmation** | 1. Click delete on scenario | Confirmation dialog with scenario name appears |

---

## 6. Settings

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| T1 | **Settings loads with tabs** | 1. Navigate to `/settings` | Projects, Milestones, Dates, Squads tabs visible |
| T2 | **Create project** | 1. Go to Projects tab, 2. Add project with name and color, 3. Save | Project appears in list |
| T3 | **Edit project** | 1. Click existing project, 2. Change name/color, 3. Save | Project updates |
| T4 | **Delete project** | 1. Delete project (with no features or after confirmation) | Project removed |
| T5 | **Create milestone** | 1. Go to Milestones tab, 2. Add milestone with name and date, 3. Save | Milestone appears |
| T6 | **Create squad** | 1. Go to Squads tab, 2. Add squad with name, 3. Save | Squad appears |
| T7 | **Switch tabs** | 1. Click Milestones tab, 2. Click Squads tab | Correct panel content shown for each tab |
| T8 | **Dates tab lists seed data** | 1. Open Dates tab | Seeded Launch due dates (e.g. `User Management Launch`) visible |
| T9 | **Create due date** | 1. Dates tab → Add date, 2. Pick project + milestone + date, 3. Create | New row appears |
| T10 | **Edit due date** | 1. Edit an entry, 2. Change date, 3. Save | Row updated |
| T11 | **Delete due date** | 1. Delete an entry, 2. Confirm | Row removed |

---

## 7. CSV Import

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| I1 | **Import wizard loads** | 1. Navigate to `/import` | Step 1 (Upload) visible |
| I2 | **Upload CSV** | 1. Upload valid CSV file | Proceeds to field mapping step |
| I3 | **Field mapping** | 1. After upload, verify auto-detected mappings | Columns mapped to title, description, project, etc. |
| I4 | **Preview import** | 1. Complete mapping, 2. Go to preview | Preview table shows rows to import |
| I5 | **Complete import** | 1. Complete full flow with valid CSV | Success message, features appear in List |
| I6 | **Import with errors** | 1. Upload CSV with invalid data | Errors shown, partial import or clear error message |

---

## 8. Auto-Schedule

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| A1 | **Auto-schedule in create modal** | 1. Create scenario with auto-schedule, 2. Set maintenance capacity, 3. Create & Schedule | Features placed on calendar |
| A2 | **Project priority order** | 1. In create modal with auto-schedule, 2. Reorder projects via drag, 3. Create & Schedule | Higher priority projects scheduled first |
| A3 | **Re-run auto-schedule** | 1. Open scenario settings, 2. Click "Re-run Auto-Schedule" | Placements updated |

---

## 9. Cross-View Consistency

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| X1 | **Feature in List appears in Calendar** | 1. Create feature in List, 2. Go to Calendar | Feature in Unplaced sidebar |
| X2 | **Placement reflects in Overview** | 1. Place feature in Calendar, 2. Go to Overview | Feature appears in correct quarter |
| X3 | **Scenario switch updates all views** | 1. Place feature in Scenario A, 2. Switch to Scenario B, 3. Go to Calendar | Scenario B's placements shown |

---

## 10. Error Handling & Edge Cases

| ID | Test Case | Steps | Expected Result |
|----|-----------|-------|-----------------|
| E1 | **Backend unavailable** | 1. Stop backend, 2. Load app | Graceful error or loading state |
| E2 | **Invalid route** | 1. Navigate to `/invalid-route` | 404 or redirect to valid route |
| E3 | **Create feature without required fields** | 1. Open Add Feature, 2. Leave title empty, 3. Submit | Submit disabled or validation error |

---

## Test Implementation Notes

- **Ordering**: Run Settings tests (T2–T6) early if tests need projects/milestones/squads
- **Isolation**: Use `test.beforeEach` to reset or seed data where possible
- **Selectors**: Prefer `data-testid` attributes for stable selectors (add to components if missing)
- **API**: Consider `page.route()` to mock API for faster, isolated tests
- **Drag-and-drop**: Use Playwright's `locator.dragTo()` for DnD interactions
