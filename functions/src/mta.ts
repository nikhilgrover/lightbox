import { transit_realtime } from 'gtfs-realtime-bindings';

type FeedKey = '1234567' | 'ace' | 'bdfm' | 'g' | 'jz' | 'nqrw' | 'l' | 'si';

const MTA_BASE = 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';

const FEED_MAP: Record<FeedKey, string> = {
  '1234567': 'nyct%2Fgtfs',
  ace: 'nyct%2Fgtfs-ace',
  bdfm: 'nyct%2Fgtfs-bdfm',
  g: 'nyct%2Fgtfs-g',
  jz: 'nyct%2Fgtfs-jz',
  nqrw: 'nyct%2Fgtfs-nqrw',
  l: 'nyct%2Fgtfs-l',
  si: 'nyct%2Fgtfs-si',
};

const ROUTE_META: Record<
  string,
  { feed: FeedKey; color: string; textColor: string; north: string; south: string }
> = {
  '1': { feed: '1234567', color: '#EE352E', textColor: '#FFFFFF', north: 'BRONX', south: 'S FERRY' },
  '2': { feed: '1234567', color: '#EE352E', textColor: '#FFFFFF', north: 'MANHATTAN', south: 'FLATBUSH' },
  '3': { feed: '1234567', color: '#EE352E', textColor: '#FFFFFF', north: 'HARLEM', south: 'NEW LOTS' },
  '4': { feed: '1234567', color: '#00933C', textColor: '#FFFFFF', north: 'WOODLAWN', south: 'CROWN HT' },
  '5': { feed: '1234567', color: '#00933C', textColor: '#FFFFFF', north: 'BRONX', south: 'FLATBUSH' },
  '6': { feed: '1234567', color: '#00933C', textColor: '#FFFFFF', north: 'PELHAM', south: 'BK BRDG' },
  '7': { feed: '1234567', color: '#B933AD', textColor: '#FFFFFF', north: 'FLUSHING', south: '34 ST' },
  A: { feed: 'ace', color: '#0039A6', textColor: '#FFFFFF', north: 'INWOOD', south: 'FAR ROCK' },
  C: { feed: 'ace', color: '#0039A6', textColor: '#FFFFFF', north: '168 ST', south: 'EUCLID' },
  E: { feed: 'ace', color: '#0039A6', textColor: '#FFFFFF', north: 'JAMAICA', south: 'WTC' },
  B: { feed: 'bdfm', color: '#FF6319', textColor: '#FFFFFF', north: 'BEDFORD', south: 'BRIGHTON' },
  D: { feed: 'bdfm', color: '#FF6319', textColor: '#FFFFFF', north: 'NORWOOD', south: 'CONEY IS' },
  F: { feed: 'bdfm', color: '#FF6319', textColor: '#FFFFFF', north: 'JAMAICA', south: 'CONEY IS' },
  M: { feed: 'bdfm', color: '#FF6319', textColor: '#FFFFFF', north: 'FOREST H', south: 'MID VILL' },
  G: { feed: 'g', color: '#6CBE45', textColor: '#FFFFFF', north: 'COURT SQ', south: 'CHURCH' },
  J: { feed: 'jz', color: '#996633', textColor: '#FFFFFF', north: 'JAMAICA', south: 'BROAD ST' },
  Z: { feed: 'jz', color: '#996633', textColor: '#FFFFFF', north: 'JAMAICA', south: 'BROAD ST' },
  L: { feed: 'l', color: '#A7A9AC', textColor: '#FFFFFF', north: '8 AV', south: 'CANARSIE' },
  N: { feed: 'nqrw', color: '#FCCC0A', textColor: '#000000', north: 'ASTORIA', south: 'CONEY IS' },
  Q: { feed: 'nqrw', color: '#FCCC0A', textColor: '#000000', north: '96 ST', south: 'CONEY IS' },
  R: { feed: 'nqrw', color: '#FCCC0A', textColor: '#000000', north: 'FOREST H', south: 'BAY RDG' },
  W: { feed: 'nqrw', color: '#FCCC0A', textColor: '#000000', north: 'ASTORIA', south: 'WHITEHLL' },
};

/**
 * Detects Brooklyn MTA GTFS stop IDs so signage reads "MANHTN" / "BKLYN"
 * from Brooklyn stations and "UPTOWN" / "DOWNTN" elsewhere (clean 5-6 char labels).
 */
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

export interface CompactArrival {
  r: string;   // routeId
  d: string;   // destination (short)
  m: number;   // minutesAway
  c: string;   // hex color
  tc: string;  // text color
}

const cache = new Map<FeedKey, { ts: number; msg: transit_realtime.FeedMessage }>();
const TTL_MS = 15_000;

async function fetchFeed(feedKey: FeedKey): Promise<transit_realtime.FeedMessage> {
  const hit = cache.get(feedKey);
  if (hit && Date.now() - hit.ts < TTL_MS) return hit.msg;

  const res = await fetch(`${MTA_BASE}${FEED_MAP[feedKey]}`);
  if (!res.ok) throw new Error(`MTA feed ${feedKey} HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const msg = transit_realtime.FeedMessage.decode(buf);
  cache.set(feedKey, { ts: Date.now(), msg });
  return msg;
}

export async function getCompactMtaArrivals(
  stopIds: string[],
  routes: string[],
  direction: 'N' | 'S' | 'BOTH',
  limit = 4
): Promise<CompactArrival[]> {
  const feeds = new Set<FeedKey>();
  for (const r of routes) {
    const meta = ROUTE_META[r];
    if (meta) feeds.add(meta.feed);
  }

  const decoded = await Promise.all(Array.from(feeds).map((f) => fetchFeed(f)));
  const validStops = new Set<string>();
  for (const s of stopIds) {
    if (direction === 'N' || direction === 'BOTH') validStops.add(`${s}N`);
    if (direction === 'S' || direction === 'BOTH') validStops.add(`${s}S`);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const arrivals: CompactArrival[] = [];

  for (const feed of decoded) {
    for (const entity of feed.entity) {
      const tu = entity.tripUpdate;
      if (!tu?.trip?.routeId || !tu.stopTimeUpdate) continue;
      const routeId = tu.trip.routeId.replace('X', '');
      if (!routes.includes(routeId)) continue;
      const meta = ROUTE_META[routeId];
      if (!meta) continue;

      for (const stu of tu.stopTimeUpdate) {
        const sid = stu.stopId;
        if (!sid || !validStops.has(sid)) continue;
        const ts = Number(stu.arrival?.time ?? stu.departure?.time ?? 0);
        if (!ts || ts < nowSec - 30) continue;
        const mins = Math.max(0, Math.round((ts - nowSec) / 60));
        if (mins > 45) continue;

        const dir = sid.endsWith('S') ? 'S' : 'N';
        arrivals.push({
          r: routeId,
          d: getDirectionLabel(sid, routeId, dir),
          m: mins,
          c: meta.color,
          tc: meta.textColor,
        });
      }
    }
  }

  arrivals.sort((a, b) => a.m - b.m);
  return arrivals.slice(0, limit);
}
