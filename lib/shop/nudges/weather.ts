// The weather of a TOWN, never of a person: the first three digits of the pincode name a district, and only that district's
// position goes to MET Norway (api.met.no, free, CC BY 4.0). No customer, address or phone position is ever sent. Pure.
import type { WeatherKind } from "./copy";

// First three digits of the pincode -> latitude, longitude of its main town. A pincode not listed gets no weather message.
export const TOWNS: Readonly<Record<string, readonly [number, number]>> = {
  "500": [17.39, 78.49], "501": [17.25, 78.4], "502": [17.62, 78.09], "503": [18.67, 78.09], "504": [19.1, 79.0], "505": [18.44, 79.13],
  "506": [17.97, 79.59], "507": [17.25, 80.15], "508": [17.06, 79.27], "509": [16.74, 77.99], "515": [14.68, 77.6], "516": [14.47, 78.82],
  "517": [13.63, 79.42], "518": [15.83, 78.04], "520": [16.51, 80.65], "521": [16.4, 80.9], "522": [16.31, 80.44], "523": [15.5, 80.05],
  "524": [14.44, 79.99], "530": [17.69, 83.22], "531": [17.69, 83.0], "532": [18.3, 83.9], "533": [17.0, 81.8], "534": [16.71, 81.1],
  "535": [18.11, 83.4], "560": [12.97, 77.59], "600": [13.08, 80.27], "400": [19.08, 72.88], "411": [18.52, 73.86], "110": [28.61, 77.21],
  "700": [22.57, 88.36],
};

export const townOf = (pincode: string): string | null => (/^\d{6}$/.test(pincode) && pincode.slice(0, 3) in TOWNS ? pincode.slice(0, 3) : null);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** What the next hours are like, from a Locationforecast 2.0 "compact" answer. Null when nothing stands out or it is unreadable. */
export function kindFrom(forecast: unknown, nowMs: number): WeatherKind | null {
  const series = (forecast as { properties?: { timeseries?: unknown } } | null)?.properties?.timeseries;
  if (!Array.isArray(series)) return null;
  const next = series.filter((s) => {
    const t = Date.parse(String((s as { time?: unknown })?.time));
    return t >= nowMs - 3_600_000 && t <= nowMs + 8 * 3_600_000;
  }) as { data?: { instant?: { details?: Record<string, unknown> }; next_6_hours?: { details?: Record<string, unknown> } } }[];
  if (next.length === 0) return null;
  const temps = next.map((s) => num(s.data?.instant?.details?.air_temperature)).filter((t): t is number => t !== null);
  const damp = next.map((s) => num(s.data?.instant?.details?.relative_humidity)).filter((t): t is number => t !== null);
  const rain = num(next[0].data?.next_6_hours?.details?.precipitation_amount) ?? 0;
  if (rain >= 2) return "rain";
  if (temps.length === 0) return null;
  const high = Math.max(...temps);
  if (high >= 34) return "hot";
  if (Math.min(...temps) <= 16) return "cold";
  if (high >= 28 && damp.length > 0 && damp.reduce((a, b) => a + b, 0) / damp.length >= 75) return "humid";
  return null;
}
