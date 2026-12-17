# Design Lock Specification — Concept A: Premium Clinical

**Status:** LOCKED (Owner Approved)  
**Source Prototype:** [concept-a/index.html](file:///d:/Pharmacy%20Nexura%20POS/concept-a/index.html), [concept-a/styles.css](file:///d:/Pharmacy%20Nexura%20POS/concept-a/styles.css), [concept-a/app.js](file:///d:/Pharmacy%20Nexura%20POS/concept-a/app.js)

---

## 1. Locked Visual Identity & Design Tokens

All production React + Tailwind + shadcn/ui components MUST strictly preserve the **Concept A: Premium Clinical** identity:

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--bg` | `#f4f7fa` | Main application canvas background |
| `--surface` | `#ffffff` | Cards, topbar, tables, modals, POS panels |
| `--surface-alt` | `#f8fafc` | Table headers, subtle hover states |
| `--navy` | `#0f2942` | Sidebar background, primary headings, primary buttons |
| `--navy-light` | `#1a3b5c` | Navy hover state |
| `--teal` | `#0d9488` | Active sidebar indicator, primary POS CTA, accents, chart bars |
| `--teal-soft` | `#e6f6f4` | Branch pill, info badges |
| `--text` | `#0f172a` | Primary body text |
| `--text-muted` | `#64748b` | Secondary labels, table headers |
| `--border` | `#e2e8f0` | 1px crisp structural borders |
| `--danger` / `--danger-soft` | `#dc2626` / `#fef2f2` | Expired batches, error states |
| `--warning` / `--warning-soft` | `#d97706` / `#fffbeb` | Near-expiry & low-stock alerts |
| `--success` / `--success-soft` | `#059669` / `#ecfdf5` | Healthy stock & reconciled status |
| `--radius` | `8px` | Card & table wrapper radius (`6px` for buttons/inputs) |

---

## 2. Locked Typography & Layout Rules

- **Fonts:** `Inter` (LTR English) and `Noto Nastaliq Urdu` / `Noto Sans Arabic` (RTL Urdu) with `14px` base size and `1.5` line-height.
- **Navigation Structure:** Persistent left/start Navy sidebar (`248px`) grouped into `Overview`, `Operations`, `Procurement`, `HR & Finance`, and `System`, paired with a `58px` white Topbar (Page Title, Branch Pill, Language Toggle, Quick Open POS button).
- **Dashboard Layout:** 4-column KPI grid above a `1.5fr / 1fr` Analytics Chart + Critical Alerts split.
- **POS Layout:** `1.4fr / 1fr` split — Left: barcode/search bar + product grid; Right: FEFO auto-allocated bill, quantity controls, PKR totals, and full-width Teal checkout CTA.
- **Inventory & Operational Views:** Clean filter toolbar above bordered full-width data tables with status badges.

---

## 3. Permitted Minor UX Improvements

The following refinements are permitted during production build without altering visual identity:
- Improved responsive breakpoints (collapsible mobile/tablet drawer for sidebar).
- Better keyboard navigation, focus rings, ARIA labels, and screen-reader accessibility.
- Enhanced table usability (sticky headers, pagination, column sorting, empty states).
- Consistent React Hook Form + Zod validation inline error states.
- Subtle skeleton loading states, toast notifications, and optimistic/disabled submit states during API calls.

---

## 4. Explicitly Prohibited Changes

- Switching to dark mode as the default or altering the Navy/Teal/White palette.
- Introducing excessive gradients, glassmorphism (`backdrop-blur`), neon glows, or decorative/bloated AI-style cards.
- Replacing the grouped sidebar or changing the core Dashboard / POS / Inventory layouts.
