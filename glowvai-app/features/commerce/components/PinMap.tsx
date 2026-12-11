import React, { useEffect, useRef, useState } from 'react';
import { BROWSER_MAPS_KEY, loadGoogleMaps, type GoogleMapsApi } from '../../../core/maps/googleMapsLoader';
import { MAP_UNAVAILABLE_TEXT, metersBetween } from '../lib/placeRules';

// The map behind the delivery pin: Google Maps (JavaScript API, loaded when this screen opens). The pin is fixed at the
// centre; the customer drags the map under it, or zooms with the on-map controls or the keyboard.
// Controlled: `center` is the pinned coordinate, `onMoveEnd` reports the coordinate under the pin when a move finishes.
// When the map cannot load (no key, script blocked, key refused) a short note is shown and `onUnavailable` is called, so the
// screen can fall back to typing the address.

export interface LatLngLike {
  latitude: number;
  longitude: number;
}

export interface PinMapProps {
  center: LatLngLike;
  zoom?: number;
  /** False until the customer has chosen a spot; the pin is then drawn faded as a hint. */
  pinned: boolean;
  onMoveEnd: (center: LatLngLike) => void;
  onUnavailable?: () => void;
}

const MOVED_METERS = 3;

export const PinMap: React.FC<PinMapProps> = ({ center, zoom = 16, pinned, onMoveEnd, onUnavailable }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GoogleMapsApi>(null);
  const lastRef = useRef<LatLngLike>(center);
  const moveRef = useRef(onMoveEnd);
  moveRef.current = onMoveEnd;
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;
  const startRef = useRef({ center, zoom });
  const [state, setState] = useState<'loading' | 'ready' | 'error'>(BROWSER_MAPS_KEY ? 'loading' : 'error');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!BROWSER_MAPS_KEY) {
      unavailableRef.current?.();
      return;
    }
    let cancelled = false;
    loadGoogleMaps(BROWSER_MAPS_KEY)
      .then((maps) => {
        if (cancelled || !hostRef.current) return;
        const start = startRef.current;
        const map = new maps.Map(hostRef.current, {
          center: { lat: start.center.latitude, lng: start.center.longitude },
          zoom: start.zoom,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          keyboardShortcuts: true,
        });
        map.addListener('dragstart', () => setDragging(true));
        map.addListener('dragend', () => setDragging(false));
        // "idle" fires once the map has stopped moving, for a drag, a zoom or a centre set from code.
        map.addListener('idle', () => {
          const c = map.getCenter();
          if (!c) return;
          const next = { latitude: c.lat(), longitude: c.lng() };
          if (metersBetween(lastRef.current, next) < MOVED_METERS) return;
          lastRef.current = next;
          moveRef.current(next);
        });
        mapRef.current = map;
        setState('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setState('error');
        unavailableRef.current?.();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The screen moved the pin (a search result, the device location): follow it without reporting it back.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || state !== 'ready') return;
    if (metersBetween(lastRef.current, center) < MOVED_METERS) return;
    lastRef.current = center;
    map.panTo({ lat: center.latitude, lng: center.longitude });
    map.setZoom(Math.max(map.getZoom() ?? 0, zoom));
  }, [center, zoom, state]);

  return (
    <div className="v7-map">
      <div className={`v7-map-frame${dragging ? ' is-dragging' : ''}`}>
        {state !== 'error' && (
          <div
            ref={hostRef}
            className="v7-map-canvas"
            role="application"
            aria-label="Map. Drag the map, or use the arrow keys, to place the pin on your delivery location. Plus and minus change the zoom."
          />
        )}
        {state === 'loading' && <p className="v7-map-note" role="status">Loading the map…</p>}
        {state === 'error' && <p className="v7-map-note is-error" role="alert">{MAP_UNAVAILABLE_TEXT}</p>}

        {state !== 'error' && (
          <div className={`v7-map-pin${pinned ? '' : ' is-idle'}`} aria-hidden="true">
            <svg viewBox="0 0 32 44" width="36" height="50">
              <path d="M16 1C8 1 2 7.2 2 15c0 10.5 14 28 14 28s14-17.500 14-28C30 7.200 24 1 16 1z" fill="#0057FB" stroke="#fff" strokeWidth="2" />
              <circle cx="16" cy="15" r="5.500" fill="#fff" />
            </svg>
            <span className="v7-map-pin-dot" />
          </div>
        )}
      </div>
    </div>
  );
};
