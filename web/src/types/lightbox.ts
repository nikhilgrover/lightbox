export type DisplayMode =
  | 'smart_auto'
  | 'art'
  | 'music'
  | 'clock'
  | 'mta'
  | 'text';

export type TextFontStyle = 'pixel_5x7' | 'compact_3x5' | 'bold_block' | 'retro_serif';
export type TextColorMode = 'solid' | 'palette' | 'rainbow';
export type TextBackdrop = 'obsidian' | 'waves' | 'aurora' | 'gradient';

export interface TextConfig {
  message: string;
  scrolling: boolean;
  scrollSpeed: number; // px per second (12 - 75)
  font: TextFontStyle;
  size: 1 | 2 | 3;
  colorMode: TextColorMode;
  color: string;
  backdrop: TextBackdrop;
}

export type ArtPattern =
  | 'waves'
  | 'aurora'
  | 'plasma'
  | 'lava'
  | 'fireplace'
  | 'rain'
  | 'gradient'
  | 'mosaic';

export type MusicStyle =
  | 'audio_waves'
  | 'spectrum'
  | 'radial'
  | 'album_eq'
  | 'beat_aurora';

export type ClockStyle =
  | 'minimal_wave'
  | 'bold_center'
  | 'analog_glow'
  | 'ambient_split';

export interface WeatherConfig {
  label: string;    // Short label shown on 64x64 matrix (e.g. "BROOKLYN", "NYC")
  cityName: string; // Full display name in web UI (e.g. "Brooklyn, NY")
  lat: number;
  lon: number;
}

export interface MtaConfig {
  stationId: string;
  stationName: string;
  stopIds: string[];
  routes: string[];
  direction: 'N' | 'S' | 'BOTH';
  maxRows: number;
}

export interface ScheduleConfig {
  autoMusicOnSpotify: boolean;
  nightDimEnabled: boolean;
  nightStartHour: number; // 0-23
  nightEndHour: number;   // 0-23
  nightBrightness: number; // 0-100
  commuteMtaEnabled: boolean;
  commuteStartHour: number;
  commuteEndHour: number;
}

export interface LightboxConfig {
  power: boolean;
  mode: DisplayMode;
  activePresetId: string | null;
  brightness: number;       // 5 - 100 (capped safely in firmware for 5V/5A PSU)
  speed: number;            // 0.1 - 3.0
  scale: number;            // 0.4 - 2.5
  artPattern: ArtPattern;
  musicStyle: MusicStyle;
  palette: [string, string, string]; // 3-stop hex gradient
  useAlbumPalette: boolean;
  audioSensitivity: number; // 0.3 - 2.5
  clockStyle: ClockStyle;
  clock24h: boolean;
  showIndoorTemp: boolean;  // Toggles outdoor weather & location bar on Clock
  weather?: WeatherConfig;
  rotationMode?: 'auto' | '0' | '90' | '180' | '270';
  tapToCycle?: boolean;
  text: TextConfig;
  mta: MtaConfig;
  schedule: ScheduleConfig;
  updatedAt: number;
}

export interface LightboxPreset {
  id: string;
  name: string;
  subtitle: string;
  emoji: string;
  builtIn?: boolean;
  patch: Partial<LightboxConfig>;
}

export interface SpotifyLinkedAccount {
  id: string;
  displayName: string;
}

export interface SpotifyTrackState {
  isPlaying: boolean;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  deviceName: string;
  accountId?: string;
  accountName?: string;
  albumArtUrl?: string;
  extractedPalette?: [string, string, string];
  progressMs: number;
  durationMs: number;
  source: 'spotify_live' | 'demo';
}

export interface MtaArrivalItem {
  routeId: string;
  destination: string;
  direction: 'N' | 'S';
  minutesAway: number;
  isArriving: boolean;
  color: string;
  textColor: string;
}

export interface AudioFrame {
  bands: number[];     // 16 normalized bands [0..1]
  bass: number;        // [0..1]
  mid: number;         // [0..1]
  treble: number;      // [0..1]
  energy: number;      // [0..1]
  beat: boolean;       // onset pulse
  beatDecay: number;   // smooth decaying beat envelope [0..1]
}

export interface DeviceTelemetry {
  fwVersion?: string;
  localIp?: string;
  indoorTempF?: number;
  indoorHumidity?: number;
  rtcSynced?: boolean;
  rotationDeg?: number;
  imuVector?: string;
  otaError?: string;
  lastSeen?: number;
}

export interface OtaRequest {
  targetVersion: string;
  url: string;
  sha256?: string;
  requestedAt: number;
}

export interface FirmwareManifest {
  version: string;
  url: string;
  size: number;
  sha256: string;
  notes?: string;
  publishedAt?: string;
}

export interface DeviceStatus {
  online: boolean;
  source: 'local_simulator' | 'firestore_live';
  activeResolvedMode: Exclude<DisplayMode, 'smart_auto'>;
  indoorTempF?: number;
  indoorHumidity?: number;
  lastHeartbeat: number;
}
