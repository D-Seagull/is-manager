import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Pressable,
  // eslint-disable-next-line no-restricted-imports -- the chip strip over the map and the panel's content; the panel pads past the nav bar
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { KeyboardPaddingView } from '@/components/keyboard-padding-view';
import { Button } from '@/components/planner/form-parts';
import { DriverBar } from '@/components/planner/map/driver-bar';
import { FilterSheet } from '@/components/planner/map/filter-sheet';
import { LookSheet } from '@/components/planner/map/look-sheet';
import { Bar, IconButton } from '@/components/planner/map/map-bar';
import { MapCanvas } from '@/components/planner/map/map-canvas';
import { MapPanel } from '@/components/planner/map/map-panel';
import { Chip, FACTS, PlaceIcon, type FactsCategory } from '@/components/planner/map/map-parts';
import { PlaceCard, usePlaceText } from '@/components/planner/map/place-card';
import { PlaceForm } from '@/components/planner/map/place-form';
import { PlaceList } from '@/components/planner/map/place-list';
import {
  MissingNote,
  NEW_VIA,
  RouteDetails,
  RouteTotals,
  useDriveTimes,
  useDuration,
} from '@/components/planner/map/route-panel';
import { afterSheet, Sheet, SheetCaption, SheetDivider, SheetItem } from '@/components/planner/sheet';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useDriverLocation } from '@/hooks/use-driver-location';
import { useDeleteParking, useSavedParkings } from '@/hooks/use-planner';
import {
  useMapSource,
  useRoadPlaces,
  useSavePlace,
  useTruckRoute,
  useUpdatePlace,
  type PlaceFacts,
} from '@/hooks/use-road-places';
import { useTripRoute } from '@/hooks/use-trip-route';
import { MAX_PARKINGS, type ParkingDraft } from '@/lib/day-plan';
import type { MapLook } from '@/lib/map-look';
import {
  CATEGORIES,
  DEFAULT_FILTER,
  HERE,
  filterPlaces,
  formatCoords,
  inPlan,
  parseCoords,
  placesNear,
  toParkingDraft,
  type Category,
  type LatLng,
  type MapPlace,
} from '@/lib/road-places';
import type { TripStop } from '@/lib/types';
import { usePlannerPrefs } from '@/store/planner-prefs';

const ROAD_KM = 5;
/** The real road can be well off a straight line. */
const STRAIGHT_KM = 20;
const NO_POINTS: LatLng[] = [];
/** The next tap says where the new parking is. */
const NEW_PLACE = 'new';
/** Points of the ruler; more than enough by hand. */
const RULER_MAX = 10;
/** The strip of buttons over the map. */
const TOP = 58;

export interface RouteMapProps {
  /** null = a route of its own, without a truck. */
  truckId: string | null;
  /** The load is on: the truck goes to an unloading. */
  loaded: boolean;
  /** Stops of the trip, in order. */
  stops: TripStop[];
  /** Whose route it is: the first line of the panel. */
  head: ReactNode;
  /** Parkings already in the plan, or only picked for it (`onClear` set). */
  parkings: ParkingDraft[];
  /** Missing = this person doesn't plan the truck. */
  onAdd?: (p: ParkingDraft) => void;
  onRemove?: (p: MapPlace) => void;
  /** Finished with choosing: to the plan with them. */
  onDone?: () => void;
  /** Set = `parkings` are only picked so far, not in a plan yet; this drops them. */
  onClear?: () => void;
  /** Start with the list of parkings open. */
  listOpen?: boolean;
  /** In a window: gets "Android's back", which says whether it closed something here. */
  backRef?: RefObject<(() => boolean) | null>;
}

/**
 * The map with parkings along a route, the web's parking-map-body.tsx on a
 * phone: buttons on top, one panel at the bottom — the route, the list, the
 * chosen place or the new one. Show it once `useMapNotes` has loaded, with a
 * `key` per truck and trip.
 */
export function RouteMap(props: RouteMapProps) {
  const { t } = useTranslation();
  if (!MapCanvas) {
    return (
      <ScreenPlaceholder
        icon="map-outline"
        title={t('planner.phone.mapNeedsUpdate')}
        subtitle={t('planner.phone.mapNeedsUpdateText')}
      />
    );
  }
  return <Body {...props} Canvas={MapCanvas} />;
}

function Body({
  Canvas,
  truckId,
  loaded,
  stops,
  head,
  parkings,
  onAdd,
  onRemove,
  onDone,
  onClear,
  listOpen = false,
  backRef,
}: RouteMapProps & { Canvas: NonNullable<typeof MapCanvas> }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const duration = useDuration();
  const trip = useTripRoute({ truckId, loaded, stops });
  const times = useDriveTimes();
  const { mapStops, route, routing, line, addVia } = trip;

  /** What the next tap on the map sets: NEW_PLACE, NEW_VIA, HERE or a stop's id. */
  const [placing, setPlacing] = useState<string | null>(null);
  /** null = not chosen: depends on whether the road is known. */
  const [chosenKm, setKm] = useState<number | null>(null);
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showList, setShowList] = useState(listOpen);
  const [details, setDetails] = useState(false);
  /** Position typed or tapped for a new parking; null = no form open. */
  const [adding, setAdding] = useState<string | null>(null);
  /** Type for a new parking picked in the map's menu; `key` opens a fresh form. */
  const [newType, setNewType] = useState<{ category: Category; key: number }>({ category: 'free', key: 0 });
  const [menu, setMenu] = useState<{ at: LatLng; placeId: string | null } | null>(null);
  const [focus, setFocus] = useState<{ at: LatLng; zoom?: number } | null>(null);
  const ticket = useMapSource();
  const keptLook = usePlannerPrefs((s) => s.mapLook);
  const keepLook = usePlannerPrefs((s) => s.setMapLook);
  /** A place from close up: the usual view stays the usual one. */
  const [closeUp, setCloseUp] = useState(false);
  const look = useMemo<MapLook>(() => (closeUp ? { ...keptLook, view: 'satellite' } : keptLook), [closeUp, keptLook]);
  const [lookOpen, setLookOpen] = useState(false);
  const here = useDriverLocation(truckId);
  /** "Скопійовано…" over the map for a moment. */
  const [said, setSaid] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 3500);
    return () => clearTimeout(timer);
  }, [said]);
  const say = (text: string) => setSaid({ text });

  // ── sizes: what is left for the map ──
  const [screen, setScreen] = useState(0);
  /** With the keyboard open, less of the same. */
  const [room, setRoom] = useState(0);
  const [bottom, setBottom] = useState(0);
  const typing = room < screen - 80;
  const maxHeight = typing ? room - Spacing.sm : Math.round(room * 0.62);

  // ── places ──
  const km = chosenKm ?? (route ? ROAD_KM : STRAIGHT_KM);
  const { data, isFetching, isError, refetch } = useRoadPlaces(line, km, !routing);
  const { data: saved } = useSavedParkings();
  const near = useMemo(() => placesNear(line, km, data?.places ?? [], saved ?? []), [line, km, data, saved]);
  const counts = useMemo(() => {
    const n: Partial<Record<Category, number>> = {};
    for (const p of near) n[p.category] = (n[p.category] ?? 0) + 1;
    return n;
  }, [near]);
  const places = useMemo(() => filterPlaces(near, filter), [near, filter]);
  const selected = places.find((p) => p.id === selectedId) ?? null;
  const text = usePlaceText(!!trip.position, line.length > 1);
  const filtersOn = [
    CATEGORIES.some((x) => filter.categories.includes(x) !== DEFAULT_FILTER.categories.includes(x)),
    filter.confirmed,
    filter.shower,
    filter.toilets,
    chosenKm !== null,
  ].filter(Boolean).length;

  const pins = useMemo(() => {
    const at = parseCoords(adding);
    return at
      ? [...mapStops, { id: NEW_PLACE, mark: 'new' as const, label: t('planner.parkingMap.newPlace'), at }]
      : mapStops;
  }, [mapStops, adding, t]);

  // ── what people say about a place ──
  const update = useUpdatePlace();
  const save = useSavePlace();
  const del = useDeleteParking();
  /**
   * One nobody has saved yet becomes a confirmed one by that: the OSM copy is
   * refreshed, not ours to edit.
   */
  const tell = async (p: MapPlace, facts: Partial<PlaceFacts>): Promise<boolean> => {
    try {
      if (p.savedId) {
        await update.mutateAsync({ id: p.savedId, ...facts });
        return true;
      }
      const { created, parking } = await save.mutateAsync({
        position: formatCoords(p),
        name: p.name || t('planner.parkingMap.defaultName'),
        kind: p.category === 'industrial' ? 'INDUSTRIAL' : 'PARKING',
        fee: p.fee,
        guarded: p.guarded,
        ...facts,
      });
      // Someone saved this spot meanwhile: it gets only what was said now.
      if (!created) await update.mutateAsync({ id: parking.id, ...facts });
      setSelectedId((id) => (id === p.id ? `saved:${parking.id}` : id));
      return true;
    } catch {
      Alert.alert(t('planner.parkingMap.placeFailed'));
      return false;
    }
  };
  /** Out of the list of all companies; a place from the shared copy stays, unconfirmed. */
  const erase = (p: MapPlace) => {
    const { savedId } = p;
    if (!savedId || del.isPending) return;
    Alert.alert(t('planner.parkingMap.deleteTitle'), t('planner.parkingMap.deleteText', { name: text.title(p) }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          del.mutate(savedId, {
            onSuccess: () => {
              setSelectedId((id) => (id === p.id ? null : id));
              say(t('planner.parkingMap.deleted'));
            },
            onError: () => Alert.alert(t('planner.parkingMap.deleteFailed')),
          }),
      },
    ]);
  };

  // ── the ruler: truck road between points tapped on the map; apart from the route ──
  const [measured, setMeasured] = useState<LatLng[] | null>(null);
  const { data: way, isFetching: measuring } = useTruckRoute(measured ?? NO_POINTS, trip.vehicle);
  const ruler = useMemo(() => {
    if (!measured) return null;
    const road = measured.length > 1 ? way : null;
    return { points: measured, line: road?.line ?? measured, road: !!road };
  }, [measured, way]);
  const measureTo = (at: LatLng) =>
    setMeasured((m) => (m && m.length < RULER_MAX ? [...m, at] : (m ?? [at])));
  /** The whole map for measuring: a card or the list would cover half of it. */
  const clearMap = () => {
    setSelectedId(null);
    setShowList(false);
    setDetails(false);
  };

  // ── what is open ──
  const select = (id: string) => {
    setSelectedId(id);
    setAdding(null);
  };
  /** A route without a trip is entered from its start to its end. */
  const addPoint = (at: LatLng) => (mapStops.length > 1 ? addVia(at, at) : trip.appendVia(at));
  const addAt = (at: LatLng, category: Category) => {
    setSelectedId(null);
    setNewType((n) => ({ category, key: n.key + 1 }));
    setAdding(formatCoords({ lat: at[0], lng: at[1] }));
  };
  const place = (at: LatLng) => {
    if (!placing) return;
    if (placing === NEW_VIA) addPoint(at);
    else if (placing === HERE) trip.setHere(at);
    else if (placing === NEW_PLACE) setAdding(formatCoords({ lat: at[0], lng: at[1] }));
    else trip.place(placing, at);
    setPlacing(null);
  };
  const copyCoords = async (at: LatLng) => {
    const coords = formatCoords({ lat: at[0], lng: at[1] });
    try {
      await Clipboard.setStringAsync(coords);
      say(t('planner.parkingMap.coordsCopied', { coords }));
    } catch {
      Alert.alert(t('planner.parkingMap.copyFailed'));
    }
  };
  /** The parking under the long press, if this person may delete it. */
  const menuPlace = menu?.placeId ? places.find((p) => p.id === menu.placeId && p.canDelete) : undefined;
  const fromMenu = (fn: (at: LatLng) => void) => () => {
    const at = menu?.at;
    setMenu(null);
    if (at) fn(at);
  };

  const chosen = parkings.filter((p) => p.name.trim() || p.coords.trim() || p.address.trim()).length;
  const full = chosen >= MAX_PARKINGS;
  const added = selected ? inPlan(selected, parkings) : false;

  /** The bar with what is picked, over the panel. */
  const pickedBar = !!onAdd && !!onDone && chosen > 0 && !placing && !typing;
  const covered = { top: TOP, bottom: Math.min(bottom + (pickedBar ? 66 : 0), Math.round(screen * 0.75)) };

  /** One panel at a time; the others wait with what is typed in them. */
  const panel = placing ? 'placing' : adding !== null ? 'form' : selected ? 'place' : showList ? 'list' : 'route';

  /** Android's back: what is on top goes first, the screen last. */
  const back = () => {
    if (placing) setPlacing(null);
    else if (adding !== null) setAdding(null);
    else if (selected) setSelectedId(null);
    else if (showList && !listOpen) setShowList(false);
    else if (measured) setMeasured(null);
    else if (details) setDetails(false);
    else return false;
    return true;
  };
  const goBack = useRef(back);
  useEffect(() => {
    goBack.current = back;
    if (backRef) backRef.current = back;
  });
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => goBack.current());
      return () => sub.remove();
    }, []),
  );

  const scroll = useRef<ScrollViewInstance>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <KeyboardPaddingView style={styles.root}>
      <View style={StyleSheet.absoluteFill} onLayout={(e) => setScreen(Math.round(e.nativeEvent.layout.height))}>
        <Canvas
          line={line}
          road={!!route}
          stops={pins}
          places={places}
          selectedId={selected?.id ?? null}
          placing={!!placing}
          look={look}
          ticket={ticket}
          vias={trip.vias}
          fitKey={bottom ? trip.fitKey : ''}
          routing={routing}
          focus={focus}
          ruler={ruler}
          covered={covered}
          onRulerAdd={measureTo}
          onRulerMove={(i, at) => setMeasured((m) => m && m.map((p, n) => (n === i ? at : p)))}
          onRulerRemove={(i) => setMeasured((m) => m && m.filter((_, n) => n !== i))}
          onSelect={select}
          onPlace={place}
          onMoveVia={trip.moveVia}
          onVia={() => {
            setSelectedId(null);
            setShowList(false);
            setDetails(true);
          }}
          onMenu={(at, placeId) => {
            setPlacing(null);
            setMenu({ at, placeId });
          }}
        />
      </View>

      <View
        pointerEvents="box-none"
        style={styles.over}
        onLayout={(e) => setRoom(Math.round(e.nativeEvent.layout.height))}
      >
        <View pointerEvents="box-none" style={typing && styles.hidden}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.strip}
            contentContainerStyle={styles.chips}
          >
            <Chip
              over
              on={filtersOn > 0}
              left={<Ionicons name="options-outline" size={17} color={c.foreground} />}
              label={t('planner.phone.filters')}
              count={filtersOn || undefined}
              onPress={() => setFiltersOpen(true)}
            />
            <Chip
              over
              on={showList}
              left={
                isFetching || routing ? (
                  <ActivityIndicator size="small" color={c.primary} style={styles.wheel} />
                ) : (
                  <Ionicons name="list" size={17} color={c.foreground} />
                )
              }
              label={t('planner.parkingMap.list')}
              count={places.length}
              onPress={() => {
                // Behind a card or a form it is not on the screen yet.
                setShowList(panel === 'list' ? false : true);
                setSelectedId(null);
                setAdding(null);
                setPlacing(null);
              }}
            />
            <Chip
              over
              on={!!measured}
              left={<Ionicons name="analytics-outline" size={17} color={c.foreground} />}
              label={t('planner.parkingMap.ruler')}
              onPress={() => {
                setPlacing(null);
                if (!measured) clearMap();
                setMeasured(measured ? null : []);
              }}
            />
            <Chip
              over
              on={adding !== null}
              left={<Ionicons name="add" size={18} color={c.foreground} />}
              label={t('planner.parkingMap.newPlace')}
              onPress={() => {
                setPlacing(null);
                setSelectedId(null);
                setAdding(adding === null ? '' : null);
              }}
            />
          </ScrollView>
          {measured ? (
            <Bar>
              <Ionicons name="analytics-outline" size={18} color="#A21CAF" />
              <View style={styles.fill} accessibilityLiveRegion="polite">
                <Text style={[styles.barText, { color: c.foreground }]}>
                  {measured.length < 2
                    ? t(measured.length ? 'planner.parkingMap.rulerNext' : 'planner.parkingMap.rulerStart')
                    : measuring
                      ? t('planner.parkingMap.routing')
                      : way
                        ? `${t('planner.parkingMap.km', { km: way.km })} · ${duration(way.minutes)}`
                        : t('planner.parkingMap.rulerFailed')}
                </Text>
                {measured.length ? (
                  <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.phone.rulerHint')}</Text>
                ) : null}
              </View>
              {measured.length ? (
                <IconButton
                  icon="trash-outline"
                  label={t('planner.parkingMap.rulerErase')}
                  onPress={() => setMeasured([])}
                />
              ) : null}
              <IconButton icon="close" label={t('planner.phone.close')} onPress={() => setMeasured(null)} />
            </Bar>
          ) : null}
          {isError && panel !== 'list' ? (
            <Bar>
              <Text style={[styles.barText, styles.fill, { color: c.foreground }]}>
                {t('planner.parkingMap.failed')}
              </Text>
              <IconButton icon="refresh" label={t('planner.parkingMap.retry')} onPress={() => void refetch()} />
            </Bar>
          ) : null}
          <DriverBar
            here={here}
            onShow={(at) => {
              setSelectedId(null);
              setFocus({ at, zoom: 12 });
            }}
          />
          {said ? (
            <Bar>
              <Ionicons name="checkmark" size={18} color={c.primary} />
              <Text accessibilityLiveRegion="polite" style={[styles.barText, styles.fill, { color: c.foreground }]}>
                {said.text}
              </Text>
            </Bar>
          ) : null}
        </View>

        <View pointerEvents="none" style={styles.fill} />

        <View pointerEvents="box-none" style={[styles.low, typing && styles.hidden]}>
          <Pressable
            onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}
            hitSlop={8}
            accessibilityRole="link"
            style={styles.source}
          >
            <Text style={styles.sourceText}>
              {ticket && look.view !== 'osm'
                ? `© HERE © OpenStreetMap${route ? ' © TomTom' : ''}`
                : `© OpenFreeMap © OpenMapTiles © OpenStreetMap${ticket && look.traffic ? ' © HERE' : ''}${route ? ' © TomTom' : ''}`}
            </Text>
          </Pressable>
          <View pointerEvents="box-none" style={styles.corner}>
            {ticket ? (
              <Chip
                over
                left={<Ionicons name="layers-outline" size={17} color={c.foreground} />}
                label={t(`planner.parkingMap.views.${look.view}`)}
                onPress={() => setLookOpen(true)}
              />
            ) : null}
            {here.data ? (
              <Chip
                over
                disabled={here.busy}
                left={
                  here.busy ? (
                    <ActivityIndicator size="small" color={c.primary} style={styles.wheel} />
                  ) : (
                    <Ionicons name="navigate-outline" size={17} color={c.primary} />
                  )
                }
                label={t('planner.driverPlace.button')}
                onPress={() => here.ask('AUTO')}
              />
            ) : null}
          </View>
        </View>

        {pickedBar ? (
          <View style={[styles.picked, { backgroundColor: c.foreground }]}>
            <Text accessibilityLiveRegion="polite" style={[styles.barText, styles.fill, { color: c.background }]}>
              {t(onClear ? 'planner.parkingMap.picked' : 'planner.parkingMap.inPlanCount', {
                count: chosen,
                max: MAX_PARKINGS,
              })}
            </Text>
            <Button
              kind="primary"
              icon="checkmark"
              label={t(onClear ? 'planner.parkingMap.addToPlan' : 'planner.parkingMap.done')}
              onPress={() => onDone?.()}
            />
            {onClear ? (
              <IconButton
                icon="close"
                color={c.background}
                label={t('planner.parkingMap.unpickAll')}
                onPress={onClear}
              />
            ) : null}
          </View>
        ) : null}

        <View onLayout={(e) => setBottom(Math.round(e.nativeEvent.layout.height))}>
          {placing ? (
            <MapPanel maxHeight={maxHeight} title={t('planner.parkingMap.tapMap')}>
              <View style={styles.placing}>
                {trip.missing.some((m) => m.id === placing) ? (
                  <Text style={[styles.barText, { color: c.foreground }]}>
                    {trip.missing.find((m) => m.id === placing)!.label}
                  </Text>
                ) : null}
                <Button icon="close" label={t('planner.parkingMap.stopPlacing')} onPress={() => setPlacing(null)} />
              </View>
            </MapPanel>
          ) : null}

          {adding !== null ? (
            <MapPanel
              hidden={panel !== 'form'}
              maxHeight={maxHeight}
              title={t('planner.parkingMap.newPlace')}
              onClose={() => setAdding(null)}
              onDown={() => setAdding(null)}
            >
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.inside}>
                <PlaceForm
                  key={newType.key}
                  initial={{ name: '', category: newType.category, guarded: false }}
                  position={adding}
                  onPosition={setAdding}
                  onPointAtMap={() => setPlacing(NEW_PLACE)}
                  onDone={(done) => {
                    setAdding(null);
                    if (!done) return;
                    setSelectedId(`saved:${done.id}`);
                    say(done.text);
                  }}
                />
              </ScrollView>
            </MapPanel>
          ) : null}

          {selected && panel === 'place' ? (
            <MapPanel
              maxHeight={maxHeight}
              title={text.title(selected)}
              onClose={() => setSelectedId(null)}
              onDown={() => setSelectedId(null)}
            >
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.inside}>
                <PlaceCard
                  key={selected.id}
                  place={selected}
                  text={text}
                  busy={update.isPending || save.isPending}
                  deleting={del.isPending}
                  pick={
                    onAdd && {
                      on: added,
                      disabled: !added && full,
                      label: added
                        ? t(onClear ? 'planner.parkingMap.unpick' : 'planner.parkingMap.removeFromPlan')
                        : full
                          ? t(onClear ? 'planner.parkingMap.pickFull' : 'planner.parkingMap.planFull', {
                              max: MAX_PARKINGS,
                            })
                          : t(onClear ? 'planner.parkingMap.pickOne' : 'planner.parkingMap.addToPlan'),
                      onPress: () => (added ? onRemove?.(selected) : onAdd(toParkingDraft(selected))),
                    }
                  }
                  onTell={(facts) => tell(selected, facts)}
                  onVia={
                    line.length > 1
                      ? () => {
                          const at: LatLng = [selected.lat, selected.lng];
                          addVia(at, at, text.title(selected));
                        }
                      : undefined
                  }
                  onCloseUp={() => {
                    setCloseUp(true);
                    setFocus({ at: [selected.lat, selected.lng] });
                  }}
                  onDelete={() => erase(selected)}
                  onSaved={(done) => {
                    setSelectedId(`saved:${done.id}`);
                    say(done.text);
                  }}
                />
              </ScrollView>
            </MapPanel>
          ) : null}

          {showList ? (
            <MapPanel
              hidden={panel !== 'list'}
              maxHeight={maxHeight}
              title={
                line.length
                  ? t('planner.parkingMap.found', { count: places.length })
                  : t('planner.parkingMap.list')
              }
              onClose={() => setShowList(false)}
              onDown={() => setShowList(false)}
            >
              <PlaceList
                places={places}
                text={text}
                state={!line.length ? 'noRoute' : isError ? 'failed' : isFetching || routing ? 'loading' : 'ready'}
                truncated={!!data?.truncated}
                pick={
                  onAdd && {
                    label: t(onClear ? 'planner.parkingMap.pickOne' : 'planner.parkingMap.addToPlan'),
                    isOn: (p) => inPlan(p, parkings),
                    full,
                    onToggle: (p, on) => (on ? onAdd(toParkingDraft(p)) : onRemove?.(p)),
                  }
                }
                onOpen={(p) => select(p.id)}
                onRetry={() => void refetch()}
                onPointAtMap={() => setPlacing(NEW_VIA)}
              />
            </MapPanel>
          ) : null}

          <MapPanel
            hidden={panel !== 'route'}
            maxHeight={maxHeight}
            head={head}
            onUp={() => setDetails(true)}
            onDown={() => setDetails(false)}
          >
            <ScrollView
              ref={scroll}
              scrollEnabled={!dragging}
              keyboardShouldPersistTaps="handled"
              style={styles.scroll}
              contentContainerStyle={styles.summary}
            >
              <RouteTotals trip={trip} times={times} />
              {details ? (
                <RouteDetails
                  trip={trip}
                  stops={stops}
                  times={times}
                  withTruck={!!truckId}
                  onPlacing={setPlacing}
                  onDragging={setDragging}
                  // The sizes are the last row: over the keyboard with them.
                  onTyping={() => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350)}
                />
              ) : (
                <MissingNote trip={trip} onPress={() => setDetails(true)} />
              )}
            </ScrollView>
            <Button
              icon={details ? 'chevron-down' : 'chevron-up'}
              label={t(details ? 'planner.phone.mapLess' : 'planner.phone.mapDetails')}
              onPress={() => setDetails(!details)}
            />
          </MapPanel>
        </View>
      </View>

      {filtersOpen ? (
        <FilterSheet
          filter={filter}
          km={km}
          counts={counts}
          confirmed={near.filter((p) => p.confirmed).length}
          shown={places.length}
          onFilter={setFilter}
          onKm={setKm}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}
      {lookOpen ? (
        <LookSheet
          look={look}
          onLook={(next) => {
            setCloseUp(false);
            keepLook(next);
          }}
          onClose={() => setLookOpen(false)}
        />
      ) : null}
      {menu ? (
        <Sheet open onClose={() => setMenu(null)} title={formatCoords({ lat: menu.at[0], lng: menu.at[1] })}>
          <SheetCaption>{t('planner.parkingMap.addParking')}</SheetCaption>
          <View style={styles.wrap}>
            {(Object.keys(FACTS) as FactsCategory[]).map((x) => (
              <Chip
                key={x}
                left={<PlaceIcon category={x} />}
                label={t(`planner.parkingMap.pickType.${x}`)}
                onPress={fromMenu((at) => addAt(at, x))}
              />
            ))}
          </View>
          <SheetDivider />
          <View>
            {truckId ? (
              <SheetItem
                left={<Ionicons name="bus-outline" size={20} color={c.foreground} />}
                title={t('planner.parkingMap.truckHere')}
                onPress={fromMenu(trip.setHere)}
              />
            ) : null}
            <SheetItem
              left={<Ionicons name="git-branch-outline" size={20} color={c.foreground} />}
              title={t('planner.parkingMap.viaHere')}
              onPress={fromMenu(addPoint)}
            />
            <SheetItem
              left={<Ionicons name="analytics-outline" size={20} color={c.foreground} />}
              title={t(measured?.length ? 'planner.parkingMap.measureTo' : 'planner.parkingMap.measureFrom')}
              disabled={(measured?.length ?? 0) >= RULER_MAX}
              onPress={fromMenu((at) => {
                if (!measured) clearMap();
                measureTo(at);
              })}
            />
            <SheetItem
              left={<Ionicons name="copy-outline" size={20} color={c.foreground} />}
              title={t('planner.parkingMap.copyCoords')}
              onPress={fromMenu((at) => void copyCoords(at))}
            />
            {menuPlace ? (
              <SheetItem
                left={<Ionicons name="trash-outline" size={20} color={c.destructive} />}
                title={t('planner.parkingMap.deletePlace')}
                color={c.destructive}
                onPress={fromMenu(() => afterSheet(() => erase(menuPlace)))}
              />
            ) : null}
          </View>
        </Sheet>
      ) : null}
    </KeyboardPaddingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  over: { flex: 1 },
  fill: { flex: 1, minWidth: 0 },
  hidden: { display: 'none' },
  strip: { flexGrow: 0 },
  chips: { gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  wheel: { transform: [{ scale: 0.75 }] },
  barText: { fontSize: 14.5, fontWeight: '600' },
  small: { fontSize: 12.5, lineHeight: 17 },
  low: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingBottom: 10 },
  source: { flex: 1 },
  corner: { alignItems: 'flex-end', gap: Spacing.sm },
  sourceText: {
    alignSelf: 'flex-start',
    fontSize: 9.5,
    color: '#374151',
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: 4,
    overflow: 'hidden',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  picked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.lg,
    marginHorizontal: Spacing.md,
    marginBottom: 10,
    paddingLeft: Spacing.md,
    paddingRight: 5,
    paddingVertical: 5,
  },
  placing: { gap: Spacing.sm, paddingTop: Spacing.xs },
  scroll: { flexGrow: 0, flexShrink: 1 },
  inside: { paddingBottom: Spacing.md },
  summary: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
