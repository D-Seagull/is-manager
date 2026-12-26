import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map,
  Marker,
  RasterSource,
  TransformRequestManager,
  ViewAnnotation,
  type CameraRef,
  type GeoJSONSourceRef,
  type LngLat,
  type MapRef,
  type PressEvent,
} from '@maplibre/maplibre-react-native';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type ImageRequireSource,
  type LayoutRectangle,
  type NativeSyntheticEvent,
} from 'react-native';

import { Button } from '@/components/planner/form-parts';
import { RouteMark } from '@/components/planner/map/map-parts';
import type { ParkingMapProps } from '@/components/planner/map/types';
import { API_URL } from '@/lib/config';
import { loadMapStyle } from '@/lib/map-style';
import type { LatLng, MapPlace } from '@/lib/road-places';
import { useAuthStore } from '@/store/auth';

/** Ours, not TomTom's: the server adds the key, so it needs the login. */
const SATELLITE = [`${API_URL}/road-places/satellite/{z}/{x}/{y}`];
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const SIGNS: Record<string, ImageRequireSource> = {
  'place-free': require('../../../assets/images/planner/place-free.png'),
  'place-free-confirmed': require('../../../assets/images/planner/place-free-confirmed.png'),
  'place-paid': require('../../../assets/images/planner/place-paid.png'),
  'place-paid-confirmed': require('../../../assets/images/planner/place-paid-confirmed.png'),
  'place-unknown': require('../../../assets/images/planner/place-unknown.png'),
  'place-unknown-confirmed': require('../../../assets/images/planner/place-unknown-confirmed.png'),
  'place-industrial': require('../../../assets/images/planner/place-industrial.png'),
  'place-industrial-confirmed': require('../../../assets/images/planner/place-industrial-confirmed.png'),
  'place-group': require('../../../assets/images/planner/place-group.png'),
};
const signOf = (p: Pick<MapPlace, 'category' | 'confirmed'>) =>
  `place-${p.category}${p.confirmed ? '-confirmed' : ''}`;

const lngLat = ([lat, lng]: LatLng): LngLat => [lng, lat];
const latLng = ([lng, lat]: LngLat): LatLng => [lat, lng];

const lineOf = (line: LatLng[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features:
    line.length > 1
      ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: line.map(lngLat) }, properties: {} }]
      : [],
});

/** A finger is wider than a sign: the closest one around the tap is meant. */
const REACH = 14;
/** The middle of a sign stands this much over its place. */
const SIGN_UP = 16;

const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;

/**
 * The map itself: route line, stops, places by colour — the web's
 * parking-map.tsx on MapLibre Native. Only `map-canvas` loads this file.
 */
export function ParkingMap(props: ParkingMapProps) {
  const { t } = useTranslation();
  const { data: look, isError, refetch } = useQuery({
    queryKey: ['map-style'],
    queryFn: loadMapStyle,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  if (look) return <LoadedMap {...props} look={look} />;
  return (
    <View style={styles.wait}>
      {isError ? (
        <>
          <Text style={styles.waitText}>{t('planner.phone.mapFailed')}</Text>
          <Button icon="refresh" label={t('planner.parkingMap.retry')} onPress={() => void refetch()} />
        </>
      ) : (
        <ActivityIndicator />
      )}
    </View>
  );
}

function LoadedMap({
  look,
  line,
  road,
  stops,
  places,
  selectedId,
  placing,
  satellite,
  vias,
  fitKey,
  routing,
  focus,
  ruler,
  covered,
  onRulerAdd,
  onRulerMove,
  onRulerRemove,
  onSelect,
  onPlace,
  onMoveVia,
  onVia,
  onMenu,
}: ParkingMapProps & { look: Awaited<ReturnType<typeof loadMapStyle>> }) {
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const placesSource = useRef<GeoJSONSourceRef>(null);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState<LayoutRectangle | null>(null);

  const signs = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: places.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: { id: p.id, confirmed: p.confirmed, icon: signOf(p) },
      })),
    }),
    [places],
  );
  const routeData = useMemo(() => lineOf(line), [line]);
  const rulerLine = ruler?.line;
  const rulerData = useMemo(() => lineOf(rulerLine ?? []), [rulerLine]);

  // ── the satellite picture ──
  const token = useAuthStore((s) => s.token);
  /** This map's own: the one behind a window must not lose its login with it. */
  const header = `planner-map-${useId()}`;
  /** The login the map's requests carry by now. */
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    if (!satellite || !token) return;
    TransformRequestManager.addHeader({
      id: header,
      name: 'Authorization',
      value: `Bearer ${token}`,
      // Nobody else may get it.
      match: `^${escaped(API_URL)}\\/road-places\\/`,
    });
    // Only then the tiles: asked for without the login they would fail.
    const timer = setTimeout(() => setSent(token));
    return () => {
      clearTimeout(timer);
      TransformRequestManager.removeHeader(header);
      setSent(null);
    };
  }, [satellite, token, header]);

  // ── the view ──
  const { top, bottom } = covered;
  const fitted = useRef<string | null>(null);
  // The whole route in view: for a new route, not for each point moved by hand.
  useEffect(() => {
    if (!ready || !fitKey || routing || !line.length || fitted.current === fitKey) return;
    fitted.current = fitKey;
    const padding = { top: top + 40, bottom: bottom + 30, left: 40, right: 40 };
    const lats = line.map((p) => p[0]);
    const lngs = line.map((p) => p[1]);
    const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    // One point, or points next to each other: no closer than zoom 11, where
    // about this much fits on a phone.
    if (north - south < 0.07 && east - west < 0.1) {
      camera.current?.easeTo({
        center: [(west + east) / 2, (south + north) / 2],
        zoom: line.length > 1 ? 11 : 8.5,
        padding,
        duration: 900,
      });
    } else camera.current?.fitBounds([west, south, east, north], { padding, duration: 900, easing: 'ease' });
  }, [ready, fitKey, routing, line, top, bottom]);

  useEffect(() => {
    if (!ready || !focus) return;
    camera.current?.flyTo({ center: lngLat(focus.at), zoom: 17, padding: { top, bottom }, duration: 1800 });
    // The panel's height alone is no reason to fly again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, focus]);

  const selected = places.find((p) => p.id === selectedId);
  const selectedData = useMemo<GeoJSON.FeatureCollection>(
    () => ({ type: 'FeatureCollection', features: signs.features.filter((f) => f.properties?.id === selectedId) }),
    [signs, selectedId],
  );
  const [lat, lng] = [selected?.lat, selected?.lng];
  // Picked in the list, or about to be under its own card: bring it into view.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !box || lat === undefined || lng === undefined) return;
    let gone = false;
    void Promise.all([m.project([lng, lat]), m.getZoom()])
      .then(([[x, y], zoom]) => {
        const low = Math.max(bottom, box.height * 0.5);
        const seen = x > 20 && x < box.width - 20 && y > top + 50 && y < box.height - low;
        if (gone || (seen && zoom >= 7)) return;
        camera.current?.easeTo({
          center: [lng, lat],
          zoom: Math.max(zoom, 9),
          padding: { top, bottom: low },
          duration: 700,
        });
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per place, not for each new size of the panel
  }, [ready, lat, lng]);

  // ── touches ──
  /** The sign or the group under the finger. */
  const under = async ([x, y]: [number, number], layers: string[]) => {
    const m = map.current;
    if (!m) return null;
    const hits = await m
      .queryRenderedFeatures(
        [
          [x - REACH, y - REACH],
          [x + REACH, y + REACH],
        ],
        { layers },
      )
      .catch(() => []);
    let best: { feature: GeoJSON.Feature; at: LngLat; away: number } | null = null;
    for (const feature of hits) {
      if (feature.geometry.type !== 'Point') continue;
      const at = feature.geometry.coordinates as LngLat;
      const [px, py] = await m.project(at);
      const away = Math.hypot(px - x, py - (feature.properties?.cluster ? 0 : SIGN_UP) - y);
      if (!best || away < best.away) best = { feature, at, away };
    }
    return best;
  };
  // From our data: the map rounds the points it draws.
  const placeUnder = async (point: [number, number]) => {
    const id = (await under(point, ['places', 'selected']))?.feature.properties?.id;
    return places.find((p) => p.id === id);
  };

  /** A touch that belonged to a movable point must not count for the map too. */
  const taken = useRef(false);
  const take = () => {
    taken.current = true;
    setTimeout(() => (taken.current = false), 500);
  };

  const press = async (e: NativeSyntheticEvent<PressEvent>) => {
    const { lngLat: at, point } = e.nativeEvent;
    if (placing) return onPlace(latLng(at));
    if (ruler) {
      const place = await placeUnder(point);
      if (taken.current) return;
      return onRulerAdd(place ? [place.lat, place.lng] : latLng(at));
    }
    const hit = await under(point, ['places', 'selected', 'clusters']);
    if (!hit) return;
    const { id, cluster, cluster_id: group } = hit.feature.properties ?? {};
    if (!cluster) return onSelect(String(id));
    // Open the group: close enough for its places to come apart.
    const zoom = await placesSource.current?.getClusterExpansionZoom(Number(group)).catch(() => null);
    if (zoom) camera.current?.easeTo({ center: hit.at, zoom: zoom + 0.5, padding: { top, bottom }, duration: 700 });
  };

  const longPress = async (e: NativeSyntheticEvent<PressEvent>) => {
    const { lngLat: at, point } = e.nativeEvent;
    const place = await placeUnder(point);
    onMenu(place ? [place.lat, place.lng] : latLng(at), place?.id ?? null);
  };

  return (
    <Map
      ref={map}
      style={styles.map}
      mapStyle={look.style}
      // Under other views and in a window: a SurfaceView cuts holes there.
      androidView="texture"
      touchRotate={false}
      touchPitch={false}
      compass={false}
      logo={false}
      // Our own line with the names, over the panel.
      attribution={false}
      onLayout={(e) => setBox(e.nativeEvent.layout)}
      onDidFinishLoadingStyle={() => setReady(true)}
      onPress={(e) => void press(e)}
      onLongPress={(e) => void longPress(e)}
    >
      <Camera ref={camera} initialViewState={{ center: [12, 50.5], zoom: 4 }} maxZoom={20} />
      <Images images={SIGNS} />

      {satellite && sent && sent === token ? (
        // Under the names of towns and roads, over everything else.
        <RasterSource key={sent} id="satellite" tiles={SATELLITE} tileSize={256} maxzoom={19}>
          <Layer id="satellite" type="raster" beforeId={look.firstLabel} />
        </RasterSource>
      ) : null}

      <GeoJSONSource id="route" data={routeData}>
        {/* White edge: a blue line is lost on a satellite picture. */}
        <Layer
          id="route-edge"
          type="line"
          layout={ROUND}
          paint={{ 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 7, 12, 12] }}
        />
        {/* Two layers: a dash can't be taken off again. */}
        <Layer
          id="route"
          type="line"
          layout={{ ...ROUND, visibility: road ? 'visible' : 'none' }}
          paint={{ 'line-color': '#1a63f5', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4, 12, 8] }}
        />
        <Layer
          id="route-straight"
          type="line"
          layout={{ ...ROUND, visibility: road ? 'none' : 'visible' }}
          paint={{
            'line-color': '#1a63f5',
            'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4, 12, 8],
            'line-dasharray': [2, 2],
          }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="ruler" data={rulerData}>
        <Layer id="ruler-edge" type="line" layout={ROUND} paint={{ 'line-color': '#ffffff', 'line-width': 8 }} />
        <Layer
          id="ruler"
          type="line"
          layout={{ ...ROUND, visibility: ruler?.road ? 'visible' : 'none' }}
          paint={{ 'line-color': '#a21caf', 'line-width': 4 }}
        />
        <Layer
          id="ruler-straight"
          type="line"
          layout={{ ...ROUND, visibility: ruler?.road ? 'none' : 'visible' }}
          paint={{ 'line-color': '#a21caf', 'line-width': 4, 'line-dasharray': [2, 2] }}
        />
      </GeoJSONSource>

      {/* From afar near places are one plate with their number. */}
      <GeoJSONSource ref={placesSource} id="places" data={signs} cluster clusterMaxZoom={8} clusterRadius={34}>
        <Layer
          id="places"
          type="symbol"
          filter={['!', ['has', 'point_count']]}
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            // The picture has a little room for the shadow under the tip.
            'icon-offset': [0, 3],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.65, 8, 0.8, 12, 1],
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            // Confirmed places are on top of the rest.
            'symbol-sort-key': ['case', ['get', 'confirmed'], 1, 0],
          }}
        />
        <Layer
          id="clusters"
          type="symbol"
          filter={['has', 'point_count']}
          layout={{
            'icon-image': 'place-group',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'text-field': ['concat', 'P ', ['get', 'point_count_abbreviated']],
            'text-size': 12,
            'text-allow-overlap': true,
            'text-ignore-placement': true,
            ...(look.font && { 'text-font': look.font }),
          }}
          paint={{ 'text-color': '#ffffff' }}
        />
      </GeoJSONSource>

      {/* The chosen one bigger, over its small sign. A layer and not a Marker: it lets touches through. */}
      <GeoJSONSource id="selected" data={selectedData}>
        <Layer
          id="selected"
          type="symbol"
          layout={{
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-offset': [0, 3],
            'icon-size': 1.5,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          }}
        />
      </GeoJSONSource>

      {stops.map((s) => (
        // A mark takes the touch away from the map: hand it on.
        <Marker key={`${s.id}:${s.at}:${s.mark}`} lngLat={lngLat(s.at)} onPress={(e) => void press(e)}>
          <View style={styles.stop}>
            <RouteMark mark={s.mark} size={26} />
          </View>
        </Marker>
      ))}
      {vias.map((v) => (
        <ViewAnnotation
          key={`${v.id}:${v.at}`}
          id={`via-${v.id}`}
          lngLat={lngLat(v.at)}
          draggable
          onPress={() => onVia(v.id)}
          onDragEnd={(e) => onMoveVia(v.id, latLng(e.nativeEvent.lngLat))}
        >
          <View style={styles.touch}>
            <View style={styles.via} />
          </View>
        </ViewAnnotation>
      ))}
      {ruler?.points.map((p, i) => (
        <ViewAnnotation
          key={`${i}:${p}`}
          id={`ruler-${i}`}
          lngLat={lngLat(p)}
          draggable
          onPress={() => {
            take();
            onRulerRemove(i);
          }}
          onDragEnd={(e) => {
            take();
            onRulerMove(i, latLng(e.nativeEvent.lngLat));
          }}
        >
          <View style={styles.touch}>
            <View style={styles.rulerDot}>
              <Text allowFontScaling={false} style={styles.rulerText}>
                {i + 1}
              </Text>
            </View>
          </View>
        </ViewAnnotation>
      ))}
    </Map>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#f3f4f2' },
  waitText: { fontSize: 15, color: '#1B1F26' },
  stop: { borderRadius: 16, borderWidth: 2.5, borderColor: '#FFFFFF' },
  // Room for a finger around the small dot.
  touch: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  via: { width: 20, height: 20, borderRadius: 10, borderWidth: 4.5, borderColor: '#1D4ED8', backgroundColor: '#FFFFFF' },
  rulerDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#A21CAF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
