// One call to POST /api/shop/catalog/availability (public, no sign-in). Never throws and gives up after 4 seconds; any
// failure is the fail-open answer (everything available).
import { FAIL_OPEN, buildRequestBody, parseAvailabilityResponse, type AvailabilityAnswer, type AvailabilityRequestItem } from './availabilityRules';

export const AVAILABILITY_TIMEOUT_MS = 4000;

export async function fetchAvailability(pincode: string, items: readonly AvailabilityRequestItem[], fetchImpl: typeof fetch = fetch): Promise<AvailabilityAnswer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AVAILABILITY_TIMEOUT_MS);
  try {
    const response = await fetchImpl('/api/shop/catalog/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildRequestBody(pincode, items)),
      signal: controller.signal,
    });
    return response.ok ? parseAvailabilityResponse(await response.json()) : FAIL_OPEN;
  } catch {
    return FAIL_OPEN;
  } finally {
    clearTimeout(timer);
  }
}
