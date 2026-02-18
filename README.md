# Weather Glass (React, no-build)

This is a small **React** frontend app that fetches from the **Weatherstack** API and displays:

- Current weather
- Historical weather (by date)
- Marine weather (best-effort; depends on your Weatherstack plan)

It uses a **glass-morphic theme** and runs **without Node/npm** by loading React + Babel from CDNs.

## Run

### Option A) Open directly

Double-click `index.html`.

> Note: Some browsers block fetch requests from `file://` origins. If requests fail, use Option B.

### Option B) Run a tiny local server (recommended)

From the `weather-glass-app` folder:

```powershell
python -m http.server 5173
```

Then open `http://localhost:5173`.

If `python` is not available, you can use any local server you already have installed.

## API Key

Paste your API key into the UI. The app stores it in your browser `localStorage` (not in files).

## Notes / Troubleshooting

- **CORS / Network errors**: If you see errors like “Request failed (likely blocked by CORS…)”, it’s typically a browser policy or endpoint restriction. Using a local server helps for `file://` issues, but **CORS restrictions must be solved by using an API that allows browser calls or by adding a backend proxy**.
- **HTTPS / plan limits**: Some Weatherstack features (including HTTPS access and some endpoints like Historical/Marine) may depend on your subscription plan. If the API returns an error object, the app will show it in the error box + raw JSON.

