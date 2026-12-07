# Smart Inventory System for Local Shops

## Project information
- University course: CS445 Software Engineering.
- Individual university project.
- Development methodology: Agile Scrum.
- Architecture: Three-tier web application.

## Technology stack
- Frontend: React and Vite.
- Backend: Python Flask.
- Database: SQLite.
- Icons: Lucide React.
- Charts: Recharts.
- Operating system: Windows 11.
- Editor: Visual Studio Code.

## Instructions for Codex
- Explain everything using simple English.
- Work one step at a time.
- Explain planned changes before implementing them.
- Wait for my approval before writing or modifying application code.
- Do not redesign existing features without permission.
- Do not restart the project from scratch.
- Inspect existing files before making changes.
- Keep the project consistent with university requirements.
- Maintain a development history for future sessions.
- Never commit or push changes without permission.

## Design requirements
- Premium, professional SaaS interface.
- Modern, clean and visually attractive.
- Smooth animations and transitions.
- Interactive charts.
- Responsive layouts.
- Dark and light modes.
- The interface should feel alive and interactive.
- Preserve the existing Smartstock dashboard design.

## Functional requirements
- Add, edit and delete products.
- Product name, SKU, category, price and quantity.
- Unique product SKUs.
- Record sales.
- Automatically update inventory within one second.
- Reject sales that exceed available stock.
- Automatically calculate sale totals.
- Configurable low-stock thresholds.
- Low-stock notifications.
- AI-powered restocking recommendations.

## Development history
- Installed VS Code, Python and Node.js.
- Created the React Vite frontend.
- Installed lucide-react and recharts.
- Built the Smartstock dashboard.
- Implemented product management.
- Implemented inventory overview.
- Implemented low-stock alerts.
- Implemented interactive demo charts.
- Implemented dark and light modes.
- Implemented browser localStorage persistence.
- Dashboard successfully launched.
- Adding a product was tested successfully.
- Created backend/.venv with Python and verified that its pip runs.
- Installed Flask 3.1.3 in backend/.venv and verified it with the Flask CLI and pip check.
- Created the SQLite products table and tested unique SKUs, integer stock quantities, and nonnegative prices, quantities, and thresholds.
- Built and tested the Flask product API against a temporary SQLite database. Product payloads use sku, name, category, price_cents, quantity, and low_stock_threshold.
- Connected React to the product API and added a SKU field and browser product import.
- Added sales recording and history. Flask calculates totals and updates stock in one SQLite transaction. Tested insufficient stock, concurrent sales, duplicate requests, and rollback.
- Replaced demo dashboard sales with recorded daily sales for 7-, 30-, and 90-day periods. Verified totals, empty days, and local date boundaries.
- Added 7-day restock forecasts based on 30 days of sales, current stock, and product thresholds. Verified date boundaries, threshold-only recommendations, and priority ordering.
- Added Reports for sales trends and low stock, and Settings for theme and the default threshold on new products. Frontend build and lint checks passed.
- Verified settings persistence, product creation/edit/delete, browser import, sales, stock updates, oversell rejection, reports, and recommendations in Edge.
- Added optional product photos with a 512 KB limit, database migration, previews, and thumbnails. Verified API behavior and upload, persistence, and removal in Edge.
- Added a sale date field that defaults to today and accepts past dates. Verified saved dates, future-date rejection, and reports in a temporary Edge workflow.
- Added date editing for saved sales. Verified in Edge that the sale moves to the correct report period and that stock and sale totals stay unchanged.
- Added sale cancellation with a single stock restoration, retained history, and exclusion from revenue trends and restock forecasts. Verified in Edge.
- Loaded a specialty coffee demo in the local SQLite database with 50 COF products and 503 sales over the preceding year. Verified both counts through the live API.
- Polished the existing Smartstock design with clearer hierarchy, navigation, table typography, contrast, and keyboard focus indicators. Verified in Edge on desktop and at 390 px.
- Updated the dashboard from the visual reference with a charcoal sidebar, compact metrics, and a combined revenue and transaction-count chart using live sales. Verified desktop and mobile layout in Edge.
- Rebuilt the Smartstock dashboard with a navy and cobalt palette, period comparisons, revenue and transaction chart modes, product rankings, and stock watch. Verified live data and desktop and mobile layouts in Edge.

- Redesigned Smartstock with a teal theme, horizontal desktop navigation, a live inventory health gauge, and direct links from stock alerts to filtered inventory. Product, inventory, and sales workflows continue to use the existing Flask API.

- Excluded the nested Vite starter and unused starter assets from Git. Local copies are available, and Smartstock runs from the top-level frontend folder.

- Added scrypt login, revocable sessions, role checks, and lockout. Added versioned product updates and archive-on-remove for sold products. Verified 23 automated tests, TC-10, and dashboard and inventory timing in Edge. Report and account setup are in docs/workshop-report.md and README.md.

## Known issues and limitations
- An accidental nested frontend/frontend folder was created.
- The correct application is in frontend/src.
- Do not run the nested frontend application.
- npm reported five high-severity vulnerabilities during setup.
- Do not run npm audit fix --force without reviewing the impact.
- Products use SQLite. Existing browser products can be imported once using the import button, and the original browser data is retained.
- Sales supports one product per entry. Theme and the default low-stock threshold are stored per browser. AI Insights uses a statistical forecast based on 30 days of recorded sales.

## Running the backend

From the project root, run:

backend\.venv\Scripts\python.exe -B -m flask --app backend/app.py run

Keep Flask running on port 5000 while using the frontend. Follow the local sign-in setup in README.md to create accounts.

## Running the frontend
Open the correct frontend folder and run:

npm.cmd run dev

Website: http://localhost:5173/

Use npm.cmd because PowerShell previously blocked npm scripts.

## Current progress
The initial frontend is working.
Backend setup started. Created backend/.venv and verified Python 3.14.1 and pip 25.3. Installed Flask 3.1.3 and verified its dependencies. Initialized the local SQLite database and verified the products table. Implemented and tested the Flask product API. Connected React to Flask for product management and verified CRUD through the Vite proxy. Implemented sales recording, sales history, and automatic stock updates. Connected the dashboard chart to recorded sales. Added statistical restocking recommendations to AI Insights. Implemented Reports and Settings. Passed an end-to-end Edge workflow using an isolated SQLite database and set the Smartstock browser title. Next, compare the implementation with the approved academic documents when available.

## Next development phases
1. Create and configure the backend folder.
2. Install Flask.
3. Create the SQLite database.
4. Build product management API endpoints.
5. Connect React to Flask.
6. Implement sales management.
7. Implement automatic inventory updates.
8. Implement AI restocking recommendations.
9. Implement reports and settings.
10. Test and polish the system.

## Academic documentation
The project already has SRS, UML modeling, architecture
and design milestone work.

Existing models include:
- Activity diagram.
- Class diagram.
- Sequence diagram.
- Three-tier configuration diagram.

Review original academic documents when available.
Do not invent or change approved academic requirements.

## Session continuity
At the end of each development session, update the
project history with completed tasks, decisions,
known issues and the next step.

Always continue from the last completed step.
