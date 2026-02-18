const { useEffect, useMemo, useRef, useState } = React;

function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

function safeJsonStringify(obj) {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

function yyyyMmDd(date) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  const y = d.getFullYear();
  const m = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  return `${y}-${m}-${day}`;
}

function coerceWeatherError(data) {
  const err = data?.error;
  if (!err) return null;
  const code = err?.code ? ` (${err.code})` : "";
  const info = err?.info ? `: ${err.info}` : "";
  return `API error${code}${info}`.trim();
}

async function fetchWeather({ endpoint, apiKey, query, units, extraParams = {} }) {
  const baseUrl = "https://api.weatherstack.com";
  const params = new URLSearchParams({
    access_key: apiKey,
    query,
    units,
    ...Object.fromEntries(Object.entries(extraParams).filter(([, v]) => v != null && v !== "")),
  });

  const url = `${baseUrl}/${endpoint}?${params.toString()}`;

  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    const msg = String(e?.message || e || "Network error");
    throw new Error(
      [
        "Request failed (likely blocked by CORS or network policy).",
        "Try running via a local server (see README) and ensure the endpoint is reachable.",
        `Details: ${msg}`,
      ].join("\n")
    );
  }

  let data;
  try {
    data = await res.json();
  } catch {
    const text = await res.text().catch(() => "");
    throw new Error(`Non-JSON response (HTTP ${res.status}).\n${text.slice(0, 800)}`);
  }

  const apiErr = coerceWeatherError(data);
  if (!res.ok || apiErr) {
    const hint = !res.ok ? `HTTP ${res.status}` : "API returned an error";
    throw new Error([hint, apiErr, `URL: ${url}`].filter(Boolean).join("\n"));
  }

  return { url, data };
}

function GlassCard({ title, subtitle, children, right }) {
  return (
    <div className="card card--flat">
      <div className="card__inner">
        <div className="top" style={{ marginBottom: 12 }}>
          <div className="title">
            <h1 style={{ fontSize: 16, margin: 0 }}>{title}</h1>
            {subtitle ? <p style={{ margin: 0 }}>{subtitle}</p> : null}
          </div>
          {right}
        </div>
        {children}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button className={cx("tabBtn", active && "tabBtn--active")} onClick={onClick} type="button">
      {children}
    </button>
  );
}

function StatusBox({ kind, title, children }) {
  return (
    <div className={cx("status", kind && `status--${kind}`)}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      <div style={{ whiteSpace: "pre-wrap" }}>{children}</div>
    </div>
  );
}

function Kpi({ label, value, sub }) {
  return (
    <div className="kpi">
      <div className="kpi__label">{label}</div>
      <div className="kpi__value">{value ?? "—"}</div>
      {sub ? <div className="kpi__sub">{sub}</div> : null}
    </div>
  );
}

function App() {
  const [tab, setTab] = useState("current"); // current | historical | marine

  const [apiKey, setApiKey] = useState(() => localStorage.getItem("weatherstack_api_key") || "");
  const [location, setLocation] = useState(() => localStorage.getItem("weatherstack_location") || "Bengaluru, IN");
  const [units, setUnits] = useState(() => localStorage.getItem("weatherstack_units") || "m"); // m,s,f

  const [historicalDate, setHistoricalDate] = useState(() => {
    const stored = localStorage.getItem("weatherstack_historical_date");
    if (stored) return stored;
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return yyyyMmDd(d);
  });

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { mode, url, data, fetchedAt }
  const [error, setError] = useState(null);

  const lastReqId = useRef(0);

  useEffect(() => localStorage.setItem("weatherstack_api_key", apiKey), [apiKey]);
  useEffect(() => localStorage.setItem("weatherstack_location", location), [location]);
  useEffect(() => localStorage.setItem("weatherstack_units", units), [units]);
  useEffect(() => localStorage.setItem("weatherstack_historical_date", historicalDate), [historicalDate]);

  const canFetch = useMemo(() => apiKey.trim().length > 0 && location.trim().length > 0, [apiKey, location]);

  async function runFetch(mode = tab) {
    if (!canFetch) {
      setError("Please enter an API key and a location.");
      return;
    }

    const reqId = ++lastReqId.current;
    setBusy(true);
    setError(null);

    try {
      if (mode === "current") {
        const { url, data } = await fetchWeather({
          endpoint: "current",
          apiKey: apiKey.trim(),
          query: location.trim(),
          units,
        });
        if (reqId !== lastReqId.current) return;
        setResult({ mode, url, data, fetchedAt: new Date().toISOString() });
        return;
      }

      if (mode === "historical") {
        const { url, data } = await fetchWeather({
          endpoint: "historical",
          apiKey: apiKey.trim(),
          query: location.trim(),
          units,
          extraParams: { historical_date: historicalDate },
        });
        if (reqId !== lastReqId.current) return;
        setResult({ mode, url, data, fetchedAt: new Date().toISOString() });
        return;
      }

      if (mode === "marine") {
        // Best effort: resolve coordinates from current weather first (for stable marine queries).
        const current = await fetchWeather({
          endpoint: "current",
          apiKey: apiKey.trim(),
          query: location.trim(),
          units,
        });
        const lat = current?.data?.location?.lat;
        const lon = current?.data?.location?.lon;
        const marineQuery =
          lat != null && lon != null && String(lat).length > 0 && String(lon).length > 0 ? `${lat},${lon}` : location.trim();

        const marine = await fetchWeather({
          endpoint: "marine",
          apiKey: apiKey.trim(),
          query: marineQuery,
          units,
        });

        if (reqId !== lastReqId.current) return;
        setResult({
          mode,
          url: marine.url,
          data: { resolvedFromCurrent: { url: current.url, data: current.data }, marine: marine.data },
          fetchedAt: new Date().toISOString(),
        });
        return;
      }
    } catch (e) {
      if (reqId !== lastReqId.current) return;
      setError(String(e?.message || e));
      setResult(null);
    } finally {
      if (reqId === lastReqId.current) setBusy(false);
    }
  }

  function clearOutput() {
    lastReqId.current += 1;
    setBusy(false);
    setError(null);
    setResult(null);
  }

  const locationSummary = useMemo(() => {
    const loc = tab === "marine" ? (result?.data?.resolvedFromCurrent?.data?.location || null) : (result?.data?.location || null);
    if (!loc) return null;
    const name = [loc.name, loc.region, loc.country].filter(Boolean).join(", ");
    const tz = loc.timezone_id || loc.timezone || null;
    const latlon = loc.lat != null && loc.lon != null ? `${loc.lat}, ${loc.lon}` : null;
    return { name, tz, latlon, localtime: loc.localtime || null };
  }, [result, tab]);

  const currentSummary = useMemo(() => {
    const cur = result?.data?.current;
    if (!cur) return null;
    return {
      temperature: cur.temperature,
      feelslike: cur.feelslike,
      humidity: cur.humidity,
      wind_speed: cur.wind_speed,
      wind_dir: cur.wind_dir,
      pressure: cur.pressure,
      cloudcover: cur.cloudcover,
      precip: cur.precip,
      uv_index: cur.uv_index,
      visibility: cur.visibility,
      weather_descriptions: cur.weather_descriptions,
      weather_icons: cur.weather_icons,
    };
  }, [result]);

  const historicalSummary = useMemo(() => {
    if (tab !== "historical" || !result?.data) return null;
    const hist = result.data?.historical?.[historicalDate];
    if (!hist) return null;
    return {
      maxtemp: hist.maxtemp,
      mintemp: hist.mintemp,
      avgtemp: hist.avgtemp,
      totalsnow: hist.totalsnow,
      sunhour: hist.sunhour,
      uv_index: hist.uv_index,
      totalprecip: hist.totalprecip,
      avgwind: hist.avgwind,
    };
  }, [result, tab, historicalDate]);

  const marineSummary = useMemo(() => {
    if (tab !== "marine" || !result?.data?.marine) return null;
    const m = result.data.marine;
    // Marine payload shape varies by plan; show best-effort KPIs from common fields.
    const firstDayKey = m?.weather ? Object.keys(m.weather)[0] : null;
    const firstDay = firstDayKey ? m.weather[firstDayKey] : null;
    const firstHour = Array.isArray(firstDay?.hourly) ? firstDay.hourly[0] : null;

    const pick = (obj, keys) => {
      for (const k of keys) {
        const v = obj?.[k];
        if (v != null && v !== "") return v;
      }
      return null;
    };

    const waterTemp = pick(firstHour, ["waterTemp_C", "waterTemp_F", "waterTemp"]);
    const waveHeight = pick(firstHour, ["sigHeight_m", "sigHeight_ft", "sigHeight"]);
    const wavePeriod = pick(firstHour, ["swellPeriod_secs", "swellPeriod", "swell_period"]);
    const windSpeed = pick(firstHour, ["windspeedKmph", "windspeedMiles", "windSpeed"]);
    const windDir = pick(firstHour, ["winddir16Point", "winddirDegree", "wind_dir"]);
    const weatherDesc = pick(firstHour, ["weatherDesc", "weather_descriptions"]);

    const descText = Array.isArray(weatherDesc) ? weatherDesc?.[0]?.value || weatherDesc?.[0] : weatherDesc;

    return { firstDayKey, waterTemp, waveHeight, wavePeriod, windSpeed, windDir, descText };
  }, [result, tab]);

  return (
    <div className="wrap">
      <div className="top">
        <div className="title">
          <h1>Weather Glass</h1>
          <p>
            Current, historical, and marine weather in a glass-morphic UI. Your API key is stored only in your browser
            (localStorage).
          </p>
        </div>
        <div className="pillRow" style={{ justifyContent: "flex-end" }}>
          <span className="pill">
            <b>Theme</b> Glass Morphic
          </span>
          <span className="pill">
            <b>Provider</b> Weatherstack
          </span>
        </div>
      </div>

      <div className="grid">
        <div className="row">
          <GlassCard
            title="Filters"
            subtitle="Set location + units, then choose a mode."
            right={
              <div className="tabs">
                <TabButton active={tab === "current"} onClick={() => setTab("current")}>
                  Current
                </TabButton>
                <TabButton active={tab === "historical"} onClick={() => setTab("historical")}>
                  Historical
                </TabButton>
                <TabButton active={tab === "marine"} onClick={() => setTab("marine")}>
                  Marine
                </TabButton>
              </div>
            }
          >
            <div className="form">
              <div className="field">
                <div className="label">API Key</div>
                <input
                  className="input"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Paste your Weatherstack access key"
                  spellCheck={false}
                />
                <div className="help">
                  If requests fail with CORS/mixed-content, run through a local server (README) or use an API proxy.
                </div>
              </div>

              <div className="field">
                <div className="label">Location</div>
                <input
                  className="input"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder='Examples: "Mumbai, IN" or "40.7128,-74.0060"'
                  spellCheck={false}
                />
                <div className="help">Tip: for Marine, coordinates are most reliable. This app resolves them from Current when possible.</div>
              </div>

              <div className="split">
                <div className="field">
                  <div className="label">Units</div>
                  <select className="select" value={units} onChange={(e) => setUnits(e.target.value)}>
                    <option value="m">Metric (°C, km/h)</option>
                    <option value="s">Scientific (K, m/s)</option>
                    <option value="f">Fahrenheit (°F, mph)</option>
                  </select>
                </div>

                <div className="field" style={{ display: tab === "historical" ? "grid" : "none" }}>
                  <div className="label">Historical date</div>
                  <input
                    className="input"
                    type="date"
                    value={historicalDate}
                    onChange={(e) => setHistoricalDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="btnRow">
                <button className="btn btn--primary" onClick={() => runFetch(tab)} disabled={!canFetch || busy} type="button">
                  {busy ? "Fetching…" : tab === "current" ? "Fetch current" : tab === "historical" ? "Fetch historical" : "Fetch marine"}
                </button>
                <button className="btn btn--ghost" onClick={clearOutput} disabled={busy} type="button">
                  Clear
                </button>
              </div>
            </div>
          </GlassCard>

          <div className="footer">
            Using docs from <a href="https://docs.apilayer.com/weatherstack/docs/api-documentation" target="_blank" rel="noreferrer">apilayer Weatherstack</a>.
            Note: Some endpoints (Historical/Marine/HTTPS) depend on your plan.
          </div>
        </div>

        <div className="row">
          <GlassCard
            title={tab === "current" ? "Current weather" : tab === "historical" ? "Historical weather" : "Marine weather"}
            subtitle="Results render as KPIs + raw JSON for transparency."
            right={
              result?.url ? (
                <span className="pill">
                  <b>Fetched</b> {new Date(result.fetchedAt).toLocaleString()}
                </span>
              ) : null
            }
          >
            <div className="row" style={{ gap: 12 }}>
              {!error && !result ? (
                <StatusBox kind="warn" title="No data yet">
                  Enter your API key + location, pick a mode, and click Fetch.
                </StatusBox>
              ) : null}

              {error ? (
                <StatusBox kind="bad" title="Request failed">
                  {error}
                </StatusBox>
              ) : null}

              {result && !error ? (
                <>
                  {locationSummary ? (
                    <div className="pillRow">
                      <span className="pill">
                        <b>Place</b> {locationSummary.name || "—"}
                      </span>
                      {locationSummary.latlon ? (
                        <span className="pill">
                          <b>Lat/Lon</b> {locationSummary.latlon}
                        </span>
                      ) : null}
                      {locationSummary.tz ? (
                        <span className="pill">
                          <b>TZ</b> {locationSummary.tz}
                        </span>
                      ) : null}
                      {locationSummary.localtime ? (
                        <span className="pill">
                          <b>Local time</b> {locationSummary.localtime}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {tab === "current" && currentSummary ? (
                    <div className="kpiGrid">
                      <Kpi label="Temperature" value={currentSummary.temperature != null ? `${currentSummary.temperature}°` : "—"} sub={currentSummary.weather_descriptions?.join(", ")} />
                      <Kpi label="Feels like" value={currentSummary.feelslike != null ? `${currentSummary.feelslike}°` : "—"} sub={`Humidity ${currentSummary.humidity ?? "—"}%`} />
                      <Kpi label="Wind" value={currentSummary.wind_speed != null ? `${currentSummary.wind_speed}` : "—"} sub={`${currentSummary.wind_dir ?? "—"}`} />
                      <Kpi label="Precip" value={currentSummary.precip != null ? `${currentSummary.precip}` : "—"} sub={`Cloud ${currentSummary.cloudcover ?? "—"}%`} />
                    </div>
                  ) : null}

                  {tab === "historical" && historicalSummary ? (
                    <div className="kpiGrid">
                      <Kpi label="Avg temp" value={historicalSummary.avgtemp != null ? `${historicalSummary.avgtemp}°` : "—"} sub={`Min ${historicalSummary.mintemp ?? "—"}° • Max ${historicalSummary.maxtemp ?? "—"}°`} />
                      <Kpi label="Precip" value={historicalSummary.totalprecip != null ? `${historicalSummary.totalprecip}` : "—"} sub={`Snow ${historicalSummary.totalsnow ?? "—"}`} />
                      <Kpi label="Sun hours" value={historicalSummary.sunhour != null ? `${historicalSummary.sunhour}` : "—"} sub={`UV ${historicalSummary.uv_index ?? "—"}`} />
                      <Kpi label="Avg wind" value={historicalSummary.avgwind != null ? `${historicalSummary.avgwind}` : "—"} sub={`Date ${historicalDate}`} />
                    </div>
                  ) : null}

                  {tab === "marine" && marineSummary ? (
                    <div className="kpiGrid">
                      <Kpi label="Water temp" value={marineSummary.waterTemp ?? "—"} sub={marineSummary.descText || "—"} />
                      <Kpi label="Wave height" value={marineSummary.waveHeight ?? "—"} sub={`Period ${marineSummary.wavePeriod ?? "—"}`} />
                      <Kpi label="Wind" value={marineSummary.windSpeed ?? "—"} sub={`${marineSummary.windDir ?? "—"}`} />
                      <Kpi label="Day" value={marineSummary.firstDayKey ?? "—"} sub="Best-effort parsing" />
                    </div>
                  ) : null}

                  <details style={{ marginTop: 10 }} open>
                    <summary>Raw JSON (debug)</summary>
                    <div className="help" style={{ marginTop: 8 }}>
                      Endpoint URL:
                      <div style={{ marginTop: 6, fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace" }}>
                        {result.url}
                      </div>
                    </div>
                    <pre style={{ marginTop: 10 }}>{safeJsonStringify(result.data)}</pre>
                  </details>
                </>
              ) : null}
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
