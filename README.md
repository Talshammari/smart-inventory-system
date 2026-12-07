# Smart Inventory System

## Team Members
-Talal Alshammari

## Abstract
Small and local retail shops often struggle to track inventory accurately, relying on manual records or overly complex enterprise systems. This leads to unexpected stockouts of fast-moving items and overstocking of slow-moving ones. Smart Inventory System is a web application that gives shop owners a simple way to manage their stock: they can add, update, and remove products, track quantities and prices in real time, and receive automatic alerts whenever an item drops below a configurable reorder threshold. The system also includes an AI-powered analyzer that reviews sales history and recommends how much of each product to restock.

## Local sign-in setup

Run the following from the project root with the backend environment installed. Flask prompts for the username and password. Use a unique password with at least 12 characters.

```powershell
backend\.venv\Scripts\python.exe -B -m flask --app backend/app.py create-user --role manager
backend\.venv\Scripts\python.exe -B -m flask --app backend/app.py create-user --role associate
backend\.venv\Scripts\python.exe -B -m flask --app backend/app.py run
```

Then run `npm.cmd run dev` from `frontend` and open [Smartstock](http://localhost:5173/). Use `SMARTSTOCK_SECURE_COOKIES=1` when deploying behind HTTPS. The [workshop report](docs/workshop-report.md) records the access policy, tests, and timings.
