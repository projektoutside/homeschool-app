import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { guestZooCommand, type ZooCommand } from '../utils/zooShop';
import { useAuth } from './AuthContext';
import { pointsApiUrl, pointsDatabaseFor } from '../lib/pointsDatabase';
import {
  type PointsAwardInput,
  type PointsAwardResult,
  RESERVED_STARS_TOTAL,
  getPointEventKey,
  normalizeStoredPointTotal,
  sanitizePointDeltaValue,
  sanitizePointValue,
} from '../utils/gamePoints';
import { GUEST_USER_ID, readGuestStorageItem } from '../utils/guestSession';

const USER_POINTS_TOTALS_TABLE = 'user_points_totals';
const APPLY_GAME_POINTS_RPC = 'apply_game_points_event';
const POINTS_CACHE_VERSION = 1;
const REMOTE_POINTS_SYNC_ENABLED = !['0', 'false', 'no', 'off'].includes(
  String(import.meta.env.VITE_ENABLE_REMOTE_POINTS_SYNC ?? 'true').trim().toLowerCase(),
);

interface PendingPointEvent {
  gameId: string;
  sessionId: string;
  eventId: string;
  points: number;
  occurredAt: string;
  label: string | null;
  meta: Record<string, unknown>;
}

interface CachedPointsState {
  version: number;
  serverTotalPoints: number;
  pendingEvents: PendingPointEvent[];
}

interface PointsContextValue {
  zooCommand:(command:ZooCommand, frameSource:string) => Promise<Record<string,unknown>>;
  garageCommand: (command: Record<string, unknown>, frameUrl: string) => Promise<{state: object; balance: number; now?: number}>;
  totalPoints: number;
  stars: number;
  loading: boolean;
  awardPoints: (input: PointsAwardInput) => Promise<PointsAwardResult>;
  spendPoints: (input: PointsAwardInput) => Promise<PointsAwardResult>;
  listPointPurchases: (gameId: string, sessionId: string) => Promise<string[]>;
  purchasePointItem: (input: PointsAwardInput) => Promise<PointsAwardResult>;
}

const PointsContext = createContext<PointsContextValue | undefined>(undefined);

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
};

const sanitizeMeta = (value: unknown): Record<string, unknown> => {
  if (!isPlainRecord(value)) {
    return {};
  }

  try {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  } catch {
    return {};
  }
};

const sanitizeOccurredAt = (value: unknown): string => {
  if (typeof value !== 'string' || !value.trim()) {
    return new Date().toISOString();
  }

  const parsedAt = Date.parse(value);
  return Number.isNaN(parsedAt) ? new Date().toISOString() : new Date(parsedAt).toISOString();
};

const sanitizePendingPointEvent = (value: unknown): PendingPointEvent | null => {
  if (!isPlainRecord(value)) {
    return null;
  }

  const gameId = typeof value.gameId === 'string' && value.gameId.trim() ? value.gameId.trim() : '';
  const sessionId = typeof value.sessionId === 'string' && value.sessionId.trim() ? value.sessionId.trim() : '';
  const eventId = typeof value.eventId === 'string' && value.eventId.trim() ? value.eventId.trim() : '';
  const points = sanitizePointDeltaValue(value.points);

  if (!gameId || !sessionId || !eventId || points === 0) {
    return null;
  }

  return {
    gameId,
    sessionId,
    eventId,
    points,
    occurredAt: sanitizeOccurredAt(value.occurredAt),
    label: typeof value.label === 'string' && value.label.trim() ? value.label.trim() : null,
    meta: sanitizeMeta(value.meta),
  };
};

const buildPointsCacheKey = (userId: string): string => {
  return `lahs.user-points.v${POINTS_CACHE_VERSION}:${userId}`;
};

const buildPointsSyncDisabledKey = (userId: string): string => {
  // Recheck the provisioned wallet in tabs that previously saw a missing schema.
  return `lahs.user-points-sync-disabled.${pointsApiUrl || 'garage-v1'}:${userId}`;
};

const isGuestUserId = (userId: string): boolean => userId === GUEST_USER_ID;

const readCachedPointsState = (userId: string, fallback: CachedPointsState = { version: POINTS_CACHE_VERSION, serverTotalPoints: 0, pendingEvents: [] }): CachedPointsState => {
  if (typeof window === 'undefined') return fallback;

  try {
    const storageKey = buildPointsCacheKey(userId);
    const raw = isGuestUserId(userId)
      ? readGuestStorageItem(storageKey)
      : window.localStorage.getItem(storageKey);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<CachedPointsState>;
    const pendingEvents = Array.isArray(parsed.pendingEvents)
      ? parsed.pendingEvents.map(sanitizePendingPointEvent).filter((event): event is PendingPointEvent => Boolean(event))
      : [];

    return {
      version: POINTS_CACHE_VERSION,
      serverTotalPoints: normalizeStoredPointTotal(parsed.serverTotalPoints),
      pendingEvents,
    };
  } catch {
    return fallback;
  }
};

const writeCachedPointsState = (userId: string, state: CachedPointsState): boolean => {
  if (typeof window === 'undefined') return false;

  try {
    const key = buildPointsCacheKey(userId);
    let garage;
    if (isGuestUserId(userId)) {
      const saved = window.localStorage.getItem(key);
      try { garage = saved ? JSON.parse(saved)?.garage : undefined; }
      catch { /* A damaged legacy cache can still be replaced by a valid points save. */ }
    }
    window.localStorage.setItem(key, JSON.stringify(garage ? {...state, garage} : state));
    return true;
  } catch {
    return false;
  }
};

async function withPointLedger<T>(userId: string, transaction: () => T | Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request(buildPointsCacheKey(userId), transaction);
  }
  return Promise.resolve().then(transaction);
}

const readPointsSyncDisabled = (userId: string): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.sessionStorage.getItem(buildPointsSyncDisabledKey(userId)) === '1';
  } catch {
    return false;
  }
};

const writePointsSyncDisabled = (userId: string, disabled: boolean): void => {
  if (typeof window === 'undefined') return;

  try {
    const storageKey = buildPointsSyncDisabledKey(userId);
    if (disabled) {
      window.sessionStorage.setItem(storageKey, '1');
      return;
    }

    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore session storage failures and continue with in-memory state.
  }
};

const getSupabaseErrorText = (value: unknown): string => {
  if (!isPlainRecord(value)) {
    return typeof value === 'string' ? value.toLowerCase() : '';
  }

  return [
    typeof value.message === 'string' ? value.message : '',
    typeof value.details === 'string' ? value.details : '',
    typeof value.hint === 'string' ? value.hint : '',
    typeof value.code === 'string' ? value.code : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
};

const isMissingPointsSchemaError = (error: unknown): boolean => {
  const status = isPlainRecord(error) && typeof error.status === 'number' ? error.status : null;
  const text = getSupabaseErrorText(error);

  if (status === 404) {
    return true;
  }

  const mentionsPointsResource = text.includes(USER_POINTS_TOTALS_TABLE) || text.includes(APPLY_GAME_POINTS_RPC);
  const indicatesMissingResource =
    text.includes('schema cache') ||
    text.includes('could not find the table') ||
    text.includes('could not find the function') ||
    text.includes('does not exist') ||
    text.includes('undefined function');

  return mentionsPointsResource && indicatesMissingResource;
};

const parseRpcTotal = (value: unknown): number => {
  if (Array.isArray(value)) {
    const firstRow = value[0];
    if (isPlainRecord(firstRow) && 'total_points' in firstRow) {
      return normalizeStoredPointTotal(firstRow.total_points);
    }

    return normalizeStoredPointTotal(firstRow);
  }

  if (isPlainRecord(value) && 'total_points' in value) {
    return normalizeStoredPointTotal(value.total_points);
  }

  return normalizeStoredPointTotal(value);
};

const parseRpcAccepted = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    const firstRow = value[0];
    if (isPlainRecord(firstRow) && 'accepted' in firstRow) {
      return Boolean(firstRow.accepted);
    }
    return true;
  }

  if (isPlainRecord(value) && 'accepted' in value) {
    return Boolean(value.accepted);
  }

  return true;
};

const parseRpcReason = (value: unknown): string | null => {
  if (Array.isArray(value)) {
    const firstRow = value[0];
    if (isPlainRecord(firstRow) && typeof firstRow.reason === 'string' && firstRow.reason.trim()) {
      return firstRow.reason.trim();
    }
    return null;
  }

  if (isPlainRecord(value) && typeof value.reason === 'string' && value.reason.trim()) {
    return value.reason.trim();
  }

  return null;
};

const getPendingPointsTotal = (events: PendingPointEvent[]): number => {
  return events.reduce((sum, event) => sum + event.points, 0);
};

const buildPointsResult = (
  accepted: boolean,
  totalPoints: number,
  reason: string | null = null,
): PointsAwardResult => ({
  accepted,
  totalPoints: normalizeStoredPointTotal(totalPoints),
  stars: RESERVED_STARS_TOTAL,
  reason,
});

export const PointsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isGuest, user } = useAuth();
  const wallet = useMemo(() => pointsDatabaseFor(isGuest ? undefined : user?.id), [isGuest, user?.id]);
  const [serverTotalPoints, setServerTotalPoints] = useState(0);
  const [pendingEvents, setPendingEvents] = useState<PendingPointEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const serverTotalRef = useRef(0);
  const pendingEventsRef = useRef<PendingPointEvent[]>([]);
  const flushInProgressRef = useRef(false);
  const seenEventKeysRef = useRef<Set<string>>(new Set());
  const pointsSyncUnavailableRef = useRef(false);
  const activeUserId = useRef(user?.id);
  useEffect(() => { activeUserId.current = user?.id; }, [user?.id]);

  const canSyncPoints = useCallback(() => Boolean(
    REMOTE_POINTS_SYNC_ENABLED && !isGuest && wallet && !pointsSyncUnavailableRef.current
  ), [isGuest, wallet]);

  const getCurrentTotalPoints = useCallback(() => {
    return normalizeStoredPointTotal(serverTotalRef.current + getPendingPointsTotal(pendingEventsRef.current));
  }, []);

  const commitState = useCallback((nextServerTotalPoints: number, nextPendingEvents: PendingPointEvent[], requireSave = false) => {
    const saved = user?.id && writeCachedPointsState(user.id, {
      version: POINTS_CACHE_VERSION,
      serverTotalPoints: nextServerTotalPoints,
      pendingEvents: nextPendingEvents,
    });
    if (requireSave && !saved) return false;
    serverTotalRef.current = nextServerTotalPoints;
    pendingEventsRef.current = nextPendingEvents;
    setServerTotalPoints(nextServerTotalPoints);
    setPendingEvents(nextPendingEvents);

    return true;
  }, [user?.id]);

  const disablePointsSync = useCallback((reason: string, error: unknown) => {
    if (pointsSyncUnavailableRef.current) {
      return;
    }

    pointsSyncUnavailableRef.current = true;
    if (user?.id) {
      writePointsSyncDisabled(user.id, true);
    }
    console.warn('Points sync is unavailable for this session because the points schema is missing.', {
      reason,
      error,
    });
  }, [user?.id]);

    const flushPendingEvents = useCallback(async () => {
        const client = wallet;
        if (
            flushInProgressRef.current
            || pointsSyncUnavailableRef.current
            || !REMOTE_POINTS_SYNC_ENABLED
            || isGuest
            || !user?.id
            || !client
        ) {
            return;
        }

    flushInProgressRef.current = true;

        try {
            while (pendingEventsRef.current.length > 0) {
                const nextEvent = pendingEventsRef.current[0];
                const { data, error } = await client.rpc(APPLY_GAME_POINTS_RPC, {
          p_game_id: nextEvent.gameId,
          p_session_id: nextEvent.sessionId,
          p_event_id: nextEvent.eventId,
          p_points: nextEvent.points,
          p_metadata: nextEvent.meta,
          p_occurred_at: nextEvent.occurredAt,
        });

        if (activeUserId.current !== user.id) return;
        if (error) {
          if (isMissingPointsSchemaError(error)) {
            disablePointsSync('apply_game_points_event', error);
            break;
          }

          console.warn('Points sync failed. Pending event will retry later.', error);
          break;
        }

        const nextEventKey = getPointEventKey(nextEvent.gameId, nextEvent.sessionId, nextEvent.eventId);
        const nextServerTotalPoints = parseRpcTotal(data);
        const accepted = parseRpcAccepted(data);
        const reason = parseRpcReason(data);

        const remainingEvents = pendingEventsRef.current.filter((pendingEvent) => {
          return getPointEventKey(pendingEvent.gameId, pendingEvent.sessionId, pendingEvent.eventId) !== nextEventKey;
        });

        seenEventKeysRef.current.add(nextEventKey);
        if (!accepted) {
          console.warn('Points sync event was not applied by the server. Reverting local pending event.', {
            gameId: nextEvent.gameId,
            sessionId: nextEvent.sessionId,
            eventId: nextEvent.eventId,
            reason,
          });
        }
        commitState(nextServerTotalPoints, remainingEvents);
      }
    } finally {
      flushInProgressRef.current = false;
    }
    }, [commitState, disablePointsSync, isGuest, user?.id, wallet]);

    useEffect(() => {
        const client = wallet;
        if (!user?.id) {
            pointsSyncUnavailableRef.current = false;
            seenEventKeysRef.current.clear();
            commitState(0, []);
            setLoading(false);
            return;
    }

    pointsSyncUnavailableRef.current = readPointsSyncDisabled(user.id);
    const cachedState = readCachedPointsState(user.id);
    seenEventKeysRef.current = new Set(
      cachedState.pendingEvents.map((event) => getPointEventKey(event.gameId, event.sessionId, event.eventId)),
    );
    commitState(cachedState.serverTotalPoints, cachedState.pendingEvents);

        if (isGuest || !REMOTE_POINTS_SYNC_ENABLED || !client || pointsSyncUnavailableRef.current) {
            setLoading(false);
            return;
        }

    let cancelled = false;
    setLoading(true);

        const hydratePoints = async () => {
            try {
                const { data, error } = await client
                    .from(USER_POINTS_TOTALS_TABLE)
                    .select('total_points')
                    .eq('user_id', user.id)
          .maybeSingle();

        if (cancelled) return;

        if (error) {
          if (isMissingPointsSchemaError(error)) {
            disablePointsSync(USER_POINTS_TOTALS_TABLE, error);
            return;
          }

          console.warn('Unable to fetch canonical user points total.', error);
          return;
        }

        const nextServerTotalPoints = normalizeStoredPointTotal(data?.total_points);
        commitState(nextServerTotalPoints, pendingEventsRef.current);
      } finally {
        if (!cancelled) {
          setLoading(false);
          void flushPendingEvents();
        }
      }
    };

    void hydratePoints();

    return () => {
      cancelled = true;
    };
  }, [commitState, disablePointsSync, flushPendingEvents, isGuest, user?.id, wallet]);

    useEffect(() => {
        const client = wallet;
        if (isGuest || !REMOTE_POINTS_SYNC_ENABLED || !user?.id || !client) {
            return;
        }

    const handleOnline = () => {
      void flushPendingEvents();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void flushPendingEvents();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushPendingEvents, isGuest, user?.id, wallet]);

  const commitPointDelta = useCallback(async (input: PointsAwardInput, spending: boolean): Promise<PointsAwardResult> => {
    const gameId = typeof input.gameId === 'string' ? input.gameId.trim() : '';
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
    const eventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
    const points = sanitizePointValue(input.points);

    if (!user?.id || !gameId || !sessionId || !eventId || points <= 0) {
      return buildPointsResult(false, getCurrentTotalPoints(), user?.id ? 'invalid' : 'not_authenticated');
    }

    return withPointLedger(user.id, () => {
      if (activeUserId.current !== user.id) return buildPointsResult(false, 0, 'not_authenticated');
      const inMemory = {
        version: POINTS_CACHE_VERSION, serverTotalPoints: serverTotalRef.current, pendingEvents: pendingEventsRef.current,
      };
      const cache = canSyncPoints() ? inMemory : readCachedPointsState(user.id, inMemory);
      const { serverTotalPoints: total, pendingEvents: events } = cache;
      const balance = normalizeStoredPointTotal(total + getPendingPointsTotal(events));
      const pointEventKey = getPointEventKey(gameId, sessionId, eventId);
      if (seenEventKeysRef.current.has(pointEventKey)
        || events.some((event) => getPointEventKey(event.gameId, event.sessionId, event.eventId) === pointEventKey)) {
        return buildPointsResult(false, balance, 'duplicate');
      }
      if (spending && balance < points) return buildPointsResult(false, balance, 'insufficient_points');

      seenEventKeysRef.current.add(pointEventKey);
      const nextEvent: PendingPointEvent = {
        gameId, sessionId, eventId,
        points: spending ? -points : points,
        occurredAt: sanitizeOccurredAt(input.occurredAt),
        label: typeof input.label === 'string' && input.label.trim() ? input.label.trim() : null,
        meta: sanitizeMeta(input.meta),
      };
      commitState(total, [...events, nextEvent]);
      void flushPendingEvents();
      return buildPointsResult(true, getCurrentTotalPoints());
    });
  }, [canSyncPoints, commitState, flushPendingEvents, getCurrentTotalPoints, user?.id]);

  const awardPoints = useCallback((input: PointsAwardInput) => commitPointDelta(input, false), [commitPointDelta]);
  const spendPoints = useCallback((input: PointsAwardInput) => commitPointDelta(input, true), [commitPointDelta]);

  useEffect(() => {
    if (!user?.id) return;
    const userId = user.id;
    const syncLocalWallet = (event: StorageEvent) => {
      if (event.key !== buildPointsCacheKey(userId) || canSyncPoints()) return;
      const cache = readCachedPointsState(userId);
      serverTotalRef.current = cache.serverTotalPoints;
      pendingEventsRef.current = cache.pendingEvents;
      setServerTotalPoints(cache.serverTotalPoints);
      setPendingEvents(cache.pendingEvents);
    };
    window.addEventListener('storage', syncLocalWallet);
    return () => window.removeEventListener('storage', syncLocalWallet);
  }, [canSyncPoints, user?.id]);

  const listPointPurchases = useCallback(async (gameId: string, sessionId: string): Promise<string[]> => {
    if (!user?.id) return [];
    if (!canSyncPoints() || !wallet) {
      return readCachedPointsState(user.id).pendingEvents
        .filter((event) => event.gameId === gameId && event.sessionId === sessionId && event.points < 0)
        .map((event) => event.eventId);
    }

    const { data, error } = await wallet.from('user_points_events')
      .select('event_id').eq('user_id', user.id).eq('game_id', gameId).eq('session_id', sessionId).lt('points', 0);
    if (error) throw error;
    return (data ?? []).map((entry) => String(entry.event_id));
  }, [canSyncPoints, user?.id, wallet]);

  const purchasePointItem = useCallback(async (input: PointsAwardInput): Promise<PointsAwardResult> => {
    const { gameId, sessionId, eventId } = input;
    const price = sanitizePointValue(input.points);
    if (!user?.id || !gameId || !sessionId || !eventId || !price) {
      return buildPointsResult(false, getCurrentTotalPoints(), 'invalid');
    }

    return withPointLedger(user.id, async () => {
      if (activeUserId.current !== user.id) return buildPointsResult(false, 0, 'not_authenticated');
      if (!canSyncPoints() || !wallet) {
        const cache = readCachedPointsState(user.id);
        const balance = normalizeStoredPointTotal(cache.serverTotalPoints + getPendingPointsTotal(cache.pendingEvents));
        if (cache.pendingEvents.some((event) => event.gameId === gameId && event.sessionId === sessionId
          && event.eventId === eventId && event.points < 0)) {
          return buildPointsResult(true, balance, 'already_owned');
        }
        if (balance < price) return buildPointsResult(false, balance, 'insufficient_points');
        const purchase: PendingPointEvent = {
          gameId, sessionId, eventId, points: -price, label: input.label ?? null,
          occurredAt: new Date().toISOString(), meta: {},
        };
        const pending = [...cache.pendingEvents, purchase];
        const saved = commitState(cache.serverTotalPoints, pending, true);
        return buildPointsResult(saved, saved ? balance - price : balance, saved ? null : 'storage_unavailable');
      }

      await flushPendingEvents();
      if (flushInProgressRef.current || pendingEventsRef.current.length || activeUserId.current !== user.id) {
        return buildPointsResult(false, getCurrentTotalPoints(), 'wallet_sync');
      }
      flushInProgressRef.current = true;
      try {
        const { data, error } = await wallet.rpc(APPLY_GAME_POINTS_RPC, {
          p_game_id: gameId, p_session_id: sessionId, p_event_id: eventId, p_points: -price,
          p_metadata: { kind: 'cosmetic' }, p_occurred_at: new Date().toISOString(),
        });
        if (error || activeUserId.current !== user.id) {
          return buildPointsResult(false, getCurrentTotalPoints(), 'wallet_sync');
        }
        const reason = parseRpcReason(data);
        const owned = reason === 'duplicate' && (await listPointPurchases(gameId, sessionId)).includes(eventId);
        if (activeUserId.current !== user.id) return buildPointsResult(false, 0, 'not_authenticated');
        commitState(parseRpcTotal(data), pendingEventsRef.current);
        return buildPointsResult(parseRpcAccepted(data) || owned, getCurrentTotalPoints(), owned ? 'already_owned' : reason);
      } finally {
        flushInProgressRef.current = false;
      }
    });
  }, [canSyncPoints, commitState, flushPendingEvents, getCurrentTotalPoints, listPointPurchases, user?.id, wallet]);

  const zooCommand = useCallback(async (command:ZooCommand, frameSource:string) => {
    const id = user?.id;
    if (!id || activeUserId.current !== id) throw Error('Wallet is loading');
    return withPointLedger(id, async () => {
      if (activeUserId.current !== id) throw Error('Player changed');
      if (isGuest) {
        const cache = readCachedPointsState(id);
        const balance = normalizeStoredPointTotal(cache.serverTotalPoints + getPendingPointsTotal(cache.pendingEvents));
        const change = await guestZooCommand(frameSource, id, cache.pendingEvents, balance, command);
        if (activeUserId.current !== id) throw Error('Player changed');
        if (change.ledger !== cache.pendingEvents && !commitState(cache.serverTotalPoints, change.ledger, true)) {
          throw Error('Could not save your zoo');
        }
        return change.result;
      }
      if (!canSyncPoints() || !wallet) throw Error('Connect to your wallet to open Your Zoo.');
      await flushPendingEvents();
      if (activeUserId.current !== id || pendingEventsRef.current.length || flushInProgressRef.current) throw Error('Wallet is syncing');
      flushInProgressRef.current = true;
      try {
        const {data,error} = await wallet.rpc('animal_zoo_inventory', {
          p_action:command.action, p_animal:command.itemId || null, p_map:command.mapId || null,
          p_copy:command.copyId || null, p_request:command.requestId, p_quantity:command.quantity,
        });
        if (error || !data || activeUserId.current !== id) throw Error('Zoo unavailable');
        commitState(normalizeStoredPointTotal(data.totalPoints), pendingEventsRef.current);
        return data;
      } finally { flushInProgressRef.current = false; }
    });
  }, [canSyncPoints, commitState, flushPendingEvents, isGuest, user?.id, wallet]);

  const garageCommand = useCallback(async (command: Record<string, unknown>, frameUrl: string) => {
    const id = user?.id;
    if (!id || activeUserId.current !== id) throw Error('Wallet is loading');
    if (isGuest) {
      const base = new URL('./garage/', frameUrl);
      if (base.origin !== window.location.origin) throw Error('Invalid garage origin');
      const model = await import(/* @vite-ignore */ new URL('model.mjs', base).href);
      const catalog = await model.loadCatalog();
      if (activeUserId.current !== id) throw Error('Player changed');
      const result = await model.localGarage(buildPointsCacheKey(id), catalog, command);
      if (activeUserId.current !== id) throw Error('Player changed');
      const cache = readCachedPointsState(id);
      serverTotalRef.current = cache.serverTotalPoints;
      pendingEventsRef.current = cache.pendingEvents;
      setServerTotalPoints(cache.serverTotalPoints);
      setPendingEvents(cache.pendingEvents);
      return result;
    }
    return withPointLedger(id, async () => {
      if (!canSyncPoints() || !wallet) throw Error('Connect to your account to open its garage.');
      await flushPendingEvents();
      if (activeUserId.current !== id || pendingEventsRef.current.length || flushInProgressRef.current) throw Error('Wallet is syncing. Try again.');
      flushInProgressRef.current = true;
      try {
        const {data,error} = await wallet.rpc('car_king_garage', {p_command: command});
        if (error || !data || activeUserId.current !== id) throw Error(error?.code === 'P0001' ? error.message : 'Account garage unavailable. Try again when connected.');
        commitState(normalizeStoredPointTotal(data.balance), pendingEventsRef.current);
        return data;
      } finally { flushInProgressRef.current = false; }
    });
  }, [canSyncPoints, commitState, flushPendingEvents, isGuest, user?.id, wallet]);

  const totalPoints = useMemo(() => {
    return normalizeStoredPointTotal(serverTotalPoints + getPendingPointsTotal(pendingEvents));
  }, [pendingEvents, serverTotalPoints]);

  const value = useMemo<PointsContextValue>(() => ({
    totalPoints,
    stars: RESERVED_STARS_TOTAL,
    loading,
    awardPoints,
    spendPoints,
    garageCommand, zooCommand, listPointPurchases,
    purchasePointItem,
  }), [awardPoints, garageCommand, zooCommand, listPointPurchases, loading, purchasePointItem, spendPoints, totalPoints]);

  return <PointsContext.Provider value={value}>{children}</PointsContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const usePoints = (): PointsContextValue => {
  const ctx = useContext(PointsContext);
  if (!ctx) {
    throw new Error('usePoints must be used within a PointsProvider');
  }
  return ctx;
};
