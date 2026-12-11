import { transit_realtime } from 'gtfs-realtime-bindings';
import { MtaArrivalItem, MtaConfig } from '../types/lightbox';

type FeedKey = '1234567' | 'ace' | 'bdfm' | 'g' | 'jz' | 'nqrw' | 'l' | 'si';

const MTA_BASE_URL = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';

const FEED_ENDPOINTS: Record<FeedKey, string> = {
  '1234567': 'nyct%2Fgtfs',
  ace: 'nyct%2Fgtfs-ace',
  bdfm: 'nyct%2Fgtfs-bdfm',
  g: 'nyct%2Fgtfs-g',
  jz: 'nyct%2Fgtfs-jz',
  nqrw: 'nyct%2Fgtfs-nqrw',
  l: 'nyct%2Fgtfs-l',
  si: 'nyct%2Fgtfs-si',
};

export const MTA_ROUTE_STYLE: Record<
  string,
  { color: string; textColor: string; feed: FeedKey; north: string; south: string }
> = {
  '1': { color: '#EE352E', textColor: '#FFFFFF', feed: '1234567', north: 'BRONX', south: 'S FERRY' },
  '2': { color: '#EE352E', textColor: '#FFFFFF', feed: '1234567', north: 'MANHATTAN', south: 'FLATBUSH' },
  '3': { color: '#EE352E', textColor: '#FFFFFF', feed: '1234567', north: 'HARLEM', south: 'NEW LOTS' },
  '4': { color: '#00933C', textColor: '#FFFFFF', feed: '1234567', north: 'WOODLAWN', south: 'CROWN HT' },
  '5': { color: '#00933C', textColor: '#FFFFFF', feed: '1234567', north: 'BRONX', south: 'FLATBUSH' },
  '6': { color: '#00933C', textColor: '#FFFFFF', feed: '1234567', north: 'PELHAM', south: 'BK BRDG' },
  '7': { color: '#B933AD', textColor: '#FFFFFF', feed: '1234567', north: 'FLUSHING', south: '34 ST' },
  A: { color: '#0039A6', textColor: '#FFFFFF', feed: 'ace', north: 'INWOOD', south: 'FAR ROCK' },
  C: { color: '#0039A6', textColor: '#FFFFFF', feed: 'ace', north: '168 ST', south: 'EUCLID' },
  E: { color: '#0039A6', textColor: '#FFFFFF', feed: 'ace', north: 'JAMAICA', south: 'WTC' },
  B: { color: '#FF6319', textColor: '#FFFFFF', feed: 'bdfm', north: 'BEDFORD', south: 'BRIGHTON' },
  D: { color: '#FF6319', textColor: '#FFFFFF', feed: 'bdfm', north: 'NORWOOD', south: 'CONEY IS' },
  F: { color: '#FF6319', textColor: '#FFFFFF', feed: 'bdfm', north: 'JAMAICA', south: 'CONEY IS' },
  M: { color: '#FF6319', textColor: '#FFFFFF', feed: 'bdfm', north: 'FOREST H', south: 'MID VILL' },
  G: { color: '#6CBE45', textColor: '#FFFFFF', feed: 'g', north: 'COURT SQ', south: 'CHURCH' },
  J: { color: '#996633', textColor: '#FFFFFF', feed: 'jz', north: 'JAMAICA', south: 'BROAD ST' },
  Z: { color: '#996633', textColor: '#FFFFFF', feed: 'jz', north: 'JAMAICA', south: 'BROAD ST' },
  L: { color: '#A7A9AC', textColor: '#FFFFFF', feed: 'l', north: '8 AV', south: 'CANARSIE' },
  N: { color: '#FCCC0A', textColor: '#000000', feed: 'nqrw', north: 'ASTORIA', south: 'CONEY IS' },
  Q: { color: '#FCCC0A', textColor: '#000000', feed: 'nqrw', north: '96 ST', south: 'CONEY IS' },
  R: { color: '#FCCC0A', textColor: '#000000', feed: 'nqrw', north: 'FOREST H', south: 'BAY RDG' },
  W: { color: '#FCCC0A', textColor: '#000000', feed: 'nqrw', north: 'ASTORIA', south: 'WHITEHLL' },
};

function getFeedsForRoutes(routes: string[]): FeedKey[] {
  const set = new Set<FeedKey>();
  for (const r of routes) {
    const meta = MTA_ROUTE_STYLE[r];
    if (meta) set.add(meta.feed);
  }
  return Array.from(set);
}

async function fetchFeed(feedKey: FeedKey): Promise<transit_realtime.FeedMessage> {
  const endpoint = FEED_ENDPOINTS[feedKey];
  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const urls = isLocal
    ? [`/mta-feed/${endpoint}`, `${MTA_BASE_URL}${endpoint}`]
    : [`${MTA_BASE_URL}${endpoint}`];

  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/x-protobuf, application/octet-stream, */*' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      return transit_realtime.FeedMessage.decode(new Uint8Array(buf));
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

function isBrooklynStop(stopId: string): boolean {
  const base = stopId.replace(/[NS]$/, '');
  const prefix = base[0];
  const num = parseInt(base.slice(1), 10);
  if (Number.isNaN(num)) {
    const allNum = parseInt(base, 10);
    return !Number.isNaN(allNum) && allNum >= 231 && allNum <= 257;
  }
  if (prefix === '2' || prefix === '3') return parseInt(base, 10) >= 231 && parseInt(base, 10) <= 257;
  if (prefix === '4') return parseInt(base, 10) >= 420 && parseInt(base, 10) <= 423;
  if (prefix === 'A') return num >= 40 && num <= 65;
  if (prefix === 'D') return num >= 24 && num <= 43;
  if (prefix === 'F') return num >= 20 && num <= 39;
  if (prefix === 'R') return num >= 28 && num <= 45;
  if (prefix === 'L') return num >= 8 && num <= 29;
  if (prefix === 'G') return num >= 22 && num <= 36;
  if (prefix === 'M') return num >= 11 && num <= 18;
  if (prefix === 'J') return num >= 20 && num <= 31;
  return false;
}

function getDirectionLabel(stopId: string, routeId: string, dir: 'N' | 'S'): string {
  if (routeId === 'L') return dir === 'N' ? 'MANHTN' : 'BKLYN';
  if (routeId === '7') return dir === 'N' ? 'QUEENS' : 'MANHTN';
  if (routeId === 'G') return dir === 'N' ? 'QUEENS' : 'BKLYN';
  if (isBrooklynStop(stopId)) {
    return dir === 'N' ? 'MANHTN' : 'BKLYN';
  }
  return dir === 'N' ? 'UPTOWN' : 'DOWNTN';
}

export function getFallbackMtaArrivals(mta: MtaConfig): MtaArrivalItem[] {
  const sampleRoutes = mta.routes.slice(0, 4);
  const mins = [1, 4, 7, 11];
  const sampleStop = mta.stopIds[0] || '';
  return sampleRoutes.map((routeId, idx) => {
    const meta = MTA_ROUTE_STYLE[routeId] ?? {
      color: '#FCCC0A',
      textColor: '#000000',
      north: 'UPTOWN',
      south: 'DOWNTN',
    };
    const dir: 'N' | 'S' = mta.direction === 'S' ? 'S' : 'N';
    return {
      routeId,
      destination: getDirectionLabel(sampleStop, routeId, dir),
      direction: dir,
      minutesAway: mins[idx] ?? idx * 3 + 2,
      isArriving: idx === 0,
      color: meta.color,
      textColor: meta.textColor,
    };
  });
}

export async function fetchLiveMtaArrivals(
  mta: MtaConfig
): Promise<{ arrivals: MtaArrivalItem[]; isLive: boolean }> {
  try {
    const feeds = getFeedsForRoutes(mta.routes);
    const decoded = await Promise.all(feeds.map((fk) => fetchFeed(fk)));
    const nowSec = Math.floor(Date.now() / 1000);
    const validStops = new Set<string>();

    for (const stopId of mta.stopIds) {
      if (mta.direction === 'N' || mta.direction === 'BOTH') validStops.add(`${stopId}N`);
      if (mta.direction === 'S' || mta.direction === 'BOTH') validStops.add(`${stopId}S`);
    }

    const items: MtaArrivalItem[] = [];
    for (const feed of decoded) {
      for (const entity of feed.entity) {
        const tu = entity.tripUpdate;
        if (!tu?.trip?.routeId || !tu.stopTimeUpdate) continue;
        const routeId = tu.trip.routeId.replace('X', '');
        if (!mta.routes.includes(routeId)) continue;
        const meta = MTA_ROUTE_STYLE[routeId];
        if (!meta) continue;

        for (const stu of tu.stopTimeUpdate) {
          const sid = stu.stopId;
          if (!sid || !validStops.has(sid)) continue;
          const ts = Number(stu.arrival?.time ?? stu.departure?.time ?? 0);
          if (!ts || ts < nowSec - 30) continue;
          const diffSec = ts - nowSec;
          const minutesAway = Math.max(0, Math.round(diffSec / 60));
          if (minutesAway > 45) continue;

          const dir: 'N' | 'S' = sid.endsWith('S') ? 'S' : 'N';
          items.push({
            routeId,
            destination: getDirectionLabel(sid, routeId, dir),
            direction: dir,
            minutesAway,
            isArriving: diffSec <= 45,
            color: meta.color,
            textColor: meta.textColor,
          });
        }
      }
    }

    items.sort((a, b) => a.minutesAway - b.minutesAway);
    if (items.length === 0) {
      return { arrivals: getFallbackMtaArrivals(mta), isLive: false };
    }
    return { arrivals: items.slice(0, 8), isLive: true };
  } catch {
    return { arrivals: getFallbackMtaArrivals(mta), isLive: false };
  }
}
