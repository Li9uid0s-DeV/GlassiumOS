import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import { VintageAndroidWeatherSky } from './VintageAndroidWeatherSky';
import { WeatherConditionKey } from '../weatherConsensus';
import { backendFetch } from '../backendConfig';

export interface SavedWeatherLocation {
  id: string;
  name: string;
  region?: string;
  lat: number;
  lon: number;
}

interface HourlyForecastItem {
  time: string;
  temp: number;
  precipProb: number;
  precipMm: number;
  windSpeed: number;
  icon: string;
  condition: string;
}

interface DailyForecastItem {
  date: string;
  day: string;
  icon: string;
  condition: string;
  high: number;
  low: number;
  precipProb: number;
  precipSum: number;
}

interface RadarFrame {
  time: number;
  path: string;
}

interface WeatherApiResponse {
  location: { name: string; lat: number; lon: number };
  temp: number;
  feelsLike: number;
  humidity: number;
  wind: number;
  windDirection: number;
  pressure: number;
  precipitation: number;
  uvIndex: number;
  sunrise: string;
  sunset: string;
  condition: string;
  icon: string;
  high: number;
  low: number;
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  radar?: {
    host: string;
    frames: RadarFrame[];
  };
  serverTimestamp: number;
  nextUpdateAt: number;
  updateIntervalMinutes: number;
}

const DEFAULT_LOCATIONS: SavedWeatherLocation[] = [
  { id: '35.676,139.650', name: '東京', region: '東京都, 日本', lat: 35.6762, lon: 139.6503 },
  { id: '34.694,135.502', name: '大阪', region: '大阪府, 日本', lat: 34.6937, lon: 135.5023 },
  { id: '43.062,141.354', name: '札幌', region: '北海道, 日本', lat: 43.0618, lon: 141.3545 },
  { id: '33.590,130.402', name: '福岡', region: '福岡県, 日本', lat: 33.5902, lon: 130.4017 },
  { id: '26.212,127.681', name: '那覇', region: '沖縄県, 日本', lat: 26.2124, lon: 127.6809 },
];

const DEFAULT_LOCATIONS_EN: SavedWeatherLocation[] = [
  { id: '35.676,139.650', name: 'Tokyo', region: 'Tokyo, Japan', lat: 35.6762, lon: 139.6503 },
  { id: '34.694,135.502', name: 'Osaka', region: 'Osaka, Japan', lat: 34.6937, lon: 135.5023 },
  { id: '43.062,141.354', name: 'Sapporo', region: 'Hokkaido, Japan', lat: 43.0618, lon: 141.3545 },
  { id: '33.590,130.402', name: 'Fukuoka', region: 'Fukuoka, Japan', lat: 33.5902, lon: 130.4017 },
  { id: '26.212,127.681', name: 'Naha', region: 'Okinawa, Japan', lat: 26.2124, lon: 127.6809 },
];

const LS_SAVED_LOCATIONS_KEY = 'glassium_weather_saved_locations_v4';
const FIVE_MINUTES_MS = 5 * 60 * 1000;

function lon2tile(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * Math.pow(2, zoom);
}

function lat2tile(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    Math.pow(2, zoom)
  );
}

export function WeatherApp() {
  const { theme, resolvedAccentHex, language } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  const [savedLocations, setSavedLocations] = useState<SavedWeatherLocation[]>(() => {
    try {
      const raw = localStorage.getItem(LS_SAVED_LOCATIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return isJa ? DEFAULT_LOCATIONS : DEFAULT_LOCATIONS_EN;
  });

  const [activeLoc, setActiveLoc] = useState<SavedWeatherLocation>(() => savedLocations[0] || DEFAULT_LOCATIONS[0]);
  const [unit, setUnit] = useState<'C' | 'F'>('C');
  const [activeTab, setActiveTab] = useState<'forecast' | 'radar'>('forecast');

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SavedWeatherLocation[]>([]);
  const [searching, setSearching] = useState(false);

  // Weather data state
  const [weather, setWeather] = useState<WeatherApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState<number>(300);

  // Radar map state
  const [mapZoom, setMapZoom] = useState<number>(6);
  const [radarFrameIdx, setRadarFrameIdx] = useState<number>(0);
  const [radarPlaying, setRadarPlaying] = useState<boolean>(false);
  const [radarOpacity, setRadarOpacity] = useState<number>(0.75);
  const [showWindOverlay, setShowWindOverlay] = useState<boolean>(true);
  const [mapPanOffset, setMapPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [mapDragging, setMapDragging] = useState<boolean>(false);
  const mapDragStartRef = React.useRef<{ startX: number; startY: number; baseX: number; baseY: number }>({
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
  });

  // 3D Weather Sky background state
  const [show3dSky, setShow3dSky] = useState<boolean>(true);
  const [wiperActive, setWiperActive] = useState<boolean>(true);
  const [wiperSweepCount, setWiperSweepCount] = useState<number>(0);
  const [skyConditionOverride, setSkyConditionOverride] = useState<'auto' | WeatherConditionKey>('auto');

  const conditionKey: WeatherConditionKey = useMemo(() => {
    if (skyConditionOverride !== 'auto') return skyConditionOverride;
    const cond = (weather?.condition || '').toLowerCase();
    if (cond.includes('雷') || cond.includes('thunder') || cond.includes('storm')) return 'Thunderstorm';
    if (cond.includes('雪') || cond.includes('snow') || cond.includes('氷') || cond.includes('sleet')) return 'Snow';
    if (cond.includes('雨') || cond.includes('rain') || cond.includes('drizzle') || cond.includes('shower')) return 'Rainy';
    if (cond.includes('曇') || cond.includes('cloud') || cond.includes('overcast') || cond.includes('霧')) return 'Cloudy';
    if (cond.includes('aurora') || cond.includes('オーロラ')) return 'Aurora';
    return 'Sunny';
  }, [weather?.condition, skyConditionOverride]);

  // Reset map pan when location or zoom changes
  useEffect(() => {
    setMapPanOffset({ x: 0, y: 0 });
  }, [activeLoc.id, mapZoom]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_SAVED_LOCATIONS_KEY, JSON.stringify(savedLocations));
    } catch {
      // ignore
    }
  }, [savedLocations]);

  const wmoCodeToCondition = useCallback((code: number): { condition: string; icon: string } => {
    if (code === 0) return { condition: isJa ? '快晴' : 'Clear', icon: '☀️' };
    if (code === 1) return { condition: isJa ? '晴れ' : 'Mainly Clear', icon: '🌤️' };
    if (code === 2) return { condition: isJa ? '一部曇り' : 'Partly Cloudy', icon: '⛅' };
    if (code === 3) return { condition: isJa ? '曇り' : 'Overcast', icon: '☁️' };
    if (code === 45 || code === 48) return { condition: isJa ? '霧' : 'Fog', icon: '🌫️' };
    if (code >= 51 && code <= 57) return { condition: isJa ? '霧雨' : 'Drizzle', icon: '🌦️' };
    if (code >= 61 && code <= 67) return { condition: isJa ? '雨' : 'Rain', icon: '🌧️' };
    if (code >= 71 && code <= 77) return { condition: isJa ? '雪' : 'Snow', icon: '❄️' };
    if (code >= 80 && code <= 82) return { condition: isJa ? 'にわか雨' : 'Showers', icon: '🌦️' };
    if (code >= 85 && code <= 86) return { condition: isJa ? '吹雪' : 'Snow Showers', icon: '🌨️' };
    if (code >= 95) return { condition: isJa ? '雷雨' : 'Thunderstorm', icon: '⛈️' };
    return { condition: isJa ? '晴れ時々曇り' : 'Partly Cloudy', icon: '⛅' };
  }, [isJa]);

  const fetchWeatherDirectFallback = useCallback(
    async (loc: SavedWeatherLocation, signal?: AbortSignal): Promise<WeatherApiResponse> => {
      const meteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(loc.lat)}&longitude=${encodeURIComponent(loc.lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,uv_index_max&timezone=auto&forecast_days=7`;
      const [meteoRes, radarRes] = await Promise.all([
        fetch(meteoUrl, { signal }),
        fetch('https://api.rainviewer.com/public/weather-maps.json', { signal }).catch(() => null),
      ]);
      if (!meteoRes.ok) {
        throw new Error(`Open-Meteo HTTP ${meteoRes.status}`);
      }
      const meteo = await meteoRes.json();
      let radarHost = 'https://tilecache.rainviewer.com';
      let radarFrames: RadarFrame[] = [];
      if (radarRes && radarRes.ok) {
        try {
          const rJson = await radarRes.json();
          if (rJson?.host) radarHost = rJson.host;
          const past = Array.isArray(rJson?.radar?.past) ? rJson.radar.past : [];
          const nowcast = Array.isArray(rJson?.radar?.nowcast) ? rJson.radar.nowcast : [];
          radarFrames = [
            ...past.slice(-6).map((f: { time: number; path: string }) => ({ time: f.time, path: f.path })),
            ...nowcast.slice(0, 3).map((f: { time: number; path: string }) => ({ time: f.time, path: f.path })),
          ];
        } catch {
          // ignore radar parse errors
        }
      }

      const curCode = Number(meteo?.current?.weather_code ?? 1);
      const curInfo = wmoCodeToCondition(curCode);
      const curTemp = Math.round(Number(meteo?.current?.temperature_2m ?? 0) * 10) / 10;

      // Align hourly forecast to the location's local current time returned by Open-Meteo (timezone=auto)
      const localNowHourKey = String(meteo?.current?.time || '').slice(0, 13);
      const hourlyTimes: string[] = Array.isArray(meteo?.hourly?.time) ? meteo.hourly.time : [];
      let startIdx = localNowHourKey
        ? hourlyTimes.findIndex((t) => String(t).startsWith(localNowHourKey))
        : -1;
      if (startIdx < 0) startIdx = 0;

      const hourly: HourlyForecastItem[] = hourlyTimes.slice(startIdx, startIdx + 24).map((t, idx) => {
        const i = startIdx + idx;
        const code = idx === 0 ? curCode : Number(meteo?.hourly?.weather_code?.[i] ?? curCode);
        const info = idx === 0 ? curInfo : wmoCodeToCondition(code);
        const rawTime = String(t).slice(11, 16);
        const formattedTime = /^\d{2}:\d{2}$/.test(rawTime)
          ? rawTime
          : `${String(idx % 24).padStart(2, '0')}:00`;
        const hourTemp =
          idx === 0
            ? curTemp
            : Math.round(Number(meteo?.hourly?.temperature_2m?.[i] ?? curTemp) * 10) / 10;
        return {
          time: formattedTime,
          temp: hourTemp,
          precipProb: Math.round(Number(meteo?.hourly?.precipitation_probability?.[i] ?? 0)),
          precipMm: Math.round(Number(meteo?.hourly?.precipitation?.[i] ?? 0) * 10) / 10,
          windSpeed: Math.round(Number(meteo?.hourly?.wind_speed_10m?.[i] ?? 0) * 10) / 10,
          icon: info.icon,
          condition: info.condition,
        };
      });

      const dayNamesJa = ['日', '月', '火', '水', '木', '金', '土'];
      const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const dailyTimes: string[] = Array.isArray(meteo?.daily?.time) ? meteo.daily.time : [];
      const daily: DailyForecastItem[] = dailyTimes.slice(0, 7).map((dateStr, i) => {
        const d = new Date(`${dateStr}T12:00:00`);
        const dayLabel = isJa
          ? i === 0 ? '今日' : i === 1 ? '明日' : `${dayNamesJa[d.getDay()] || '月'}曜`
          : i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayNamesEn[d.getDay()] || 'Mon';
        const code = Number(meteo?.daily?.weather_code?.[i] ?? 1);
        const info = wmoCodeToCondition(code);
        return {
          date: String(dateStr),
          day: dayLabel,
          icon: info.icon,
          condition: info.condition,
          high: Math.round(Number(meteo?.daily?.temperature_2m_max?.[i] ?? curTemp)),
          low: Math.round(Number(meteo?.daily?.temperature_2m_min?.[i] ?? curTemp)),
          precipProb: Math.round(Number(meteo?.daily?.precipitation_probability_max?.[i] ?? 0)),
          precipSum: Math.round(Number(meteo?.daily?.precipitation_sum?.[i] ?? 0) * 10) / 10,
        };
      });

      const optNum = (raw: unknown, decimals = 0): number => {
        if (raw === null || raw === undefined || raw === '') return Number.NaN;
        const n = Number(raw);
        if (!Number.isFinite(n)) return Number.NaN;
        const factor = Math.pow(10, decimals);
        return Math.round(n * factor) / factor;
      };
      const nowMs = Date.now();
      return {
        location: { lat: loc.lat, lon: loc.lon, name: loc.name },
        temp: curTemp,
        feelsLike: Math.round(Number(meteo?.current?.apparent_temperature ?? curTemp) * 10) / 10,
        humidity: optNum(meteo?.current?.relative_humidity_2m, 0),
        wind: optNum(meteo?.current?.wind_speed_10m, 1),
        windDirection: optNum(meteo?.current?.wind_direction_10m, 0),
        pressure: optNum(meteo?.current?.surface_pressure, 0),
        precipitation: optNum(meteo?.current?.precipitation, 1),
        uvIndex: optNum(meteo?.daily?.uv_index_max?.[0], 0),
        sunrise: String(meteo?.daily?.sunrise?.[0] || '').slice(11, 16) || '--:--',
        sunset: String(meteo?.daily?.sunset?.[0] || '').slice(11, 16) || '--:--',
        condition: curInfo.condition,
        icon: curInfo.icon,
        high: daily[0]?.high ?? Math.round(curTemp),
        low: daily[0]?.low ?? Math.round(curTemp),
        hourly,
        daily,
        radar: {
          host: radarHost,
          frames: radarFrames,
        },
        serverTimestamp: nowMs,
        nextUpdateAt: nowMs + FIVE_MINUTES_MS,
        updateIntervalMinutes: 5,
      };
    },
    [isJa, wmoCodeToCondition]
  );

  const nextSyncAtRef = useRef<number>(Date.now() + FIVE_MINUTES_MS);
  const fetchInFlightRef = useRef<boolean>(false);
  const fetchGenRef = useRef<number>(0);
  const weatherAbortRef = useRef<AbortController | null>(null);

  const fetchWeatherForLocation = useCallback(
    async (loc: SavedWeatherLocation, force = false) => {
      weatherAbortRef.current?.abort();
      const controller = new AbortController();
      weatherAbortRef.current = controller;
      const gen = ++fetchGenRef.current;
      fetchInFlightRef.current = true;
      setLoading(true);
      setErrorMsg(null);
      try {
        let data: WeatherApiResponse | null = null;
        try {
          const url = `/api/weather?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(loc.lon)}&name=${encodeURIComponent(loc.name)}${force ? '&force=1' : ''}`;
          const backendSignal =
            typeof AbortSignal.any === 'function'
              ? AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
              : controller.signal;
          const res = await backendFetch(url, { signal: backendSignal });
          if (controller.signal.aborted || fetchGenRef.current !== gen) return;
          if (res.ok) {
            const ct = res.headers.get('content-type') || '';
            if (ct.includes('json')) {
              const parsed = (await res.json()) as WeatherApiResponse;
              if (parsed && (typeof parsed.temp === 'number' || Array.isArray(parsed.daily))) {
                data = parsed;
              }
            }
          }
        } catch {
          if (controller.signal.aborted || fetchGenRef.current !== gen) return;
          // Fall through to direct Open-Meteo + RainViewer fetch
        }

        if (!data) {
          const fallbackSignal =
            typeof AbortSignal.any === 'function'
              ? AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])
              : controller.signal;
          data = await fetchWeatherDirectFallback(loc, fallbackSignal);
        }

        if (controller.signal.aborted || fetchGenRef.current !== gen) return;

        // Ensure current slot ("現在") in hourly list matches the fetched current reading from the same response
        if (data && Array.isArray(data.hourly) && data.hourly.length > 0) {
          const normalizedHourly = data.hourly.map((h, idx) => {
            const cleanTime = /^\d{1,2}:\d{2}$/.test(String(h.time || ''))
              ? String(h.time).padStart(5, '0')
              : String(h.time || '--:--');
            if (idx === 0) {
              return {
                ...h,
                time: cleanTime,
                temp: data!.temp,
                icon: data!.icon || h.icon,
                condition: data!.condition || h.condition,
              };
            }
            return { ...h, time: cleanTime };
          });
          data = { ...data, hourly: normalizedHourly };
        }

        setWeather(data);
        if (data.radar?.frames && data.radar.frames.length > 0) {
          setRadarFrameIdx(data.radar.frames.length - 1);
        }
        const nextAt = Math.max(
          Date.now() + 10_000,
          data.nextUpdateAt || Date.now() + FIVE_MINUTES_MS
        );
        nextSyncAtRef.current = nextAt;
        setCountdownSec(Math.max(10, Math.ceil((nextAt - Date.now()) / 1000)));
      } catch {
        if (fetchGenRef.current !== gen) return;
        const retryAt = Date.now() + FIVE_MINUTES_MS;
        nextSyncAtRef.current = retryAt;
        setCountdownSec(Math.round(FIVE_MINUTES_MS / 1000));
        setErrorMsg(
          isJa
            ? '天気情報の取得に失敗しました。ネットワーク接続を確認してください。'
            : 'Failed to fetch weather data. Please check your network connection.'
        );
      } finally {
        if (fetchGenRef.current === gen) {
          fetchInFlightRef.current = false;
          setLoading(false);
        }
      }
    },
    [fetchWeatherDirectFallback, isJa]
  );

  // Initial fetch whenever the selected location changes (cancels any superseded fetch)
  useEffect(() => {
    nextSyncAtRef.current = Date.now() + FIVE_MINUTES_MS;
    void fetchWeatherForLocation(activeLoc, false);
    return () => {
      weatherAbortRef.current?.abort();
    };
  }, [activeLoc, fetchWeatherForLocation]);

  // Single 1-second scheduler driving both the countdown display and 5-minute refresh
  useEffect(() => {
    const t = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((nextSyncAtRef.current - Date.now()) / 1000));
      setCountdownSec(remaining);
      if (remaining <= 0 && !fetchInFlightRef.current) {
        nextSyncAtRef.current = Date.now() + FIVE_MINUTES_MS;
        setCountdownSec(Math.round(FIVE_MINUTES_MS / 1000));
        void fetchWeatherForLocation(activeLoc, true);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [activeLoc, fetchWeatherForLocation]);

  // Radar animation loop
  useEffect(() => {
    const frames = weather?.radar?.frames || [];
    if (!radarPlaying || frames.length <= 1) return;
    const id = setInterval(() => {
      setRadarFrameIdx((prev) => (prev + 1) % frames.length);
    }, 850);
    return () => clearInterval(id);
  }, [radarPlaying, weather?.radar?.frames]);

  const [isComposing, setIsComposing] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchGenRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const executeLocationSearch = useCallback(async (queryText: string) => {
    const q = queryText.trim();
    if (!q) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }

    const gen = ++searchGenRef.current;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearching(true);

    const hasJapaneseChars = /[ぁ-んァ-ヶ一-龯]/.test(q);
    const strippedSuffix = q.replace(/(?:都道府県|[都道府県市区町村])$/, '').trim();
    const normalizedCandidates = Array.from(
      new Set([q, strippedSuffix.length >= 2 ? strippedSuffix : ''].filter(Boolean))
    );

    const fetchOpenMeteo = async (
      name: string,
      lang: 'ja' | 'en',
      countryCode?: string
    ): Promise<SavedWeatherLocation[]> => {
      const params = new URLSearchParams({
        name,
        count: '8',
        language: lang,
        format: 'json',
      });
      if (countryCode) params.set('countryCode', countryCode);
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
        { signal: controller.signal }
      );
      if (!geoRes.ok) return [];
      const geoData = await geoRes.json();
      const rawResults = Array.isArray(geoData?.results) ? geoData.results : [];
      return rawResults.map(
        (r: { id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({
          id: `${r.latitude.toFixed(3)},${r.longitude.toFixed(3)}`,
          name: r.name,
          region: [r.admin1, r.country].filter(Boolean).join(', '),
          lat: r.latitude,
          lon: r.longitude,
        })
      );
    };

    try {
      let found: SavedWeatherLocation[] = [];

      // 1. Try backend weather search first
      try {
        const res = await backendFetch(`/api/weather/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('json')) {
            const data = (await res.json()) as { results?: SavedWeatherLocation[] };
            if (Array.isArray(data.results) && data.results.length > 0) {
              found = data.results;
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
      }

      // 2. Fallback to direct Open-Meteo Geocoding even if backend returned [] (with suffix normalization & JP retry)
      if (found.length === 0) {
        const primaryLang: 'ja' | 'en' = hasJapaneseChars || isJa ? 'ja' : 'en';
        for (const candidate of normalizedCandidates) {
          if (controller.signal.aborted) return;
          if (hasJapaneseChars) {
            const jpMatches = await fetchOpenMeteo(candidate, 'ja', 'JP');
            if (jpMatches.length > 0) {
              found = jpMatches;
              break;
            }
          }
          const generalMatches = await fetchOpenMeteo(candidate, primaryLang);
          if (generalMatches.length > 0) {
            found = generalMatches;
            break;
          }
        }
      }

      if (gen !== searchGenRef.current || controller.signal.aborted) return;

      // Deduplicate nearby coordinate hits
      const deduped: SavedWeatherLocation[] = [];
      const seen = new Set<string>();
      for (const item of found) {
        const key = `${item.lat.toFixed(2)},${item.lon.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
      }

      setSearchResults(deduped);
      setHasSearched(true);
    } catch {
      if (gen !== searchGenRef.current || controller.signal.aborted) return;
      setSearchResults([]);
      setHasSearched(true);
    } finally {
      if (gen === searchGenRef.current) {
        setSearching(false);
      }
    }
  }, [isJa]);

  // Debounced live search when typing city names (paused during IME composition)
  useEffect(() => {
    if (isComposing) return;
    const q = searchQuery.trim();
    if (!q) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void executeLocationSearch(q);
    }, 340);
    return () => window.clearTimeout(timer);
  }, [searchQuery, isComposing, executeLocationSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isComposing) return;
    await executeLocationSearch(searchQuery);
  };

  const isLocationSaved = useMemo(
    () => savedLocations.some((s) => s.id === activeLoc.id || (Math.abs(s.lat - activeLoc.lat) < 0.02 && Math.abs(s.lon - activeLoc.lon) < 0.02)),
    [savedLocations, activeLoc]
  );

  const toggleSaveActiveLocation = () => {
    if (isLocationSaved) {
      if (savedLocations.length <= 1) return; // keep at least 1 saved location
      const next = savedLocations.filter(
        (s) => s.id !== activeLoc.id && !(Math.abs(s.lat - activeLoc.lat) < 0.02 && Math.abs(s.lon - activeLoc.lon) < 0.02)
      );
      setSavedLocations(next);
    } else {
      setSavedLocations((prev) => [...prev, activeLoc]);
    }
  };

  const removeSavedLocation = (locId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (savedLocations.length <= 1) return;
    const next = savedLocations.filter((s) => s.id !== locId);
    setSavedLocations(next);
    if (activeLoc.id === locId && next.length > 0) {
      setActiveLoc(next[0]);
    }
  };

  const fmtTemp = (c: number) => (unit === 'C' ? Math.round(c) : Math.round((c * 9) / 5 + 32));

  // Compute 5x5 slippy map tiles (1280x1280) around activeLoc (lat, lon) so wide/maximized windows are completely filled
  const tileGrid = useMemo(() => {
    const exactX = lon2tile(activeLoc.lon, mapZoom);
    const exactY = lat2tile(activeLoc.lat, mapZoom);
    const centerTileX = Math.floor(exactX);
    const centerTileY = Math.floor(exactY);
    const offsetX = (exactX - centerTileX) * 256;
    const offsetY = (exactY - centerTileY) * 256;
    const maxTile = Math.pow(2, mapZoom);

    const tiles: Array<{ dx: number; dy: number; x: number; y: number; z: number }> = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = ((centerTileX + dx) % maxTile + maxTile) % maxTile;
        const ty = Math.max(0, Math.min(maxTile - 1, centerTileY + dy));
        tiles.push({ dx, dy, x: tx, y: ty, z: mapZoom });
      }
    }
    return { tiles, offsetX, offsetY };
  }, [activeLoc.lat, activeLoc.lon, mapZoom]);

  const radarFrames = weather?.radar?.frames || [];
  const activeRadarFrame = radarFrames[radarFrameIdx] || radarFrames[radarFrames.length - 1];
  const radarHost = weather?.radar?.host || 'https://tilecache.rainviewer.com';

  const lastSyncStr = weather?.serverTimestamp
    ? new Date(weather.serverTimestamp).toLocaleTimeString('ja-JP', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '--:--';

  const nextMin = Math.floor(countdownSec / 60);
  const nextSec = String(countdownSec % 60).padStart(2, '0');

  const cardGlassClass = isLight
    ? show3dSky
      ? 'weather-sky-preserve bg-white/85 backdrop-blur-md border-slate-200/90 text-slate-900 shadow-sm'
      : 'bg-white border-slate-200 text-slate-900 shadow-sm'
    : show3dSky
    ? 'weather-sky-preserve bg-slate-950/60 backdrop-blur-md border-white/15 text-white shadow-lg'
    : 'bg-white/[0.04] border-white/10 text-white';

  return (
    <div
      className={`h-full flex flex-col overflow-hidden select-none relative ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950/90 text-white'
      }`}
    >
      {/* Top Bar: Location Search, Saved Locations, View Tabs, 5-Min Sync Status */}
      <div
        className={`relative z-30 px-4 py-3 border-b flex flex-col gap-2.5 shrink-0 ${
          isLight ? 'bg-white/90 border-slate-200' : 'bg-slate-900/85 border-white/10'
        } backdrop-blur-xl`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Location Search Form */}
          <form onSubmit={handleSearch} className="relative flex items-center gap-1.5 flex-1 min-w-[220px] max-w-md">
            <div
              className={`flex items-center gap-2 flex-1 px-3 py-1.5 rounded-xl border ${
                isLight ? 'bg-slate-100 border-slate-300' : 'bg-black/40 border-white/15'
              }`}
            >
              <Icon name="Search" size={14} className="opacity-60 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={(e) => {
                  setIsComposing(false);
                  const val = e.currentTarget.value;
                  setSearchQuery(val);
                  if (!val.trim()) {
                    setSearchResults([]);
                    setHasSearched(false);
                  }
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHasSearched(false);
                  if (!e.target.value.trim()) setSearchResults([]);
                }}
                placeholder={isJa ? '都市名・地域を検索 (例: 横浜市, 京都府, 仙台, London)...' : 'Search city or region (e.g. Tokyo, Yokohama, London)...'}
                className="w-full bg-transparent text-xs outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    searchAbortRef.current?.abort();
                    setSearchQuery('');
                    setSearchResults([]);
                    setHasSearched(false);
                  }}
                  className="opacity-50 hover:opacity-100 text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching}
              style={{ backgroundColor: resolvedAccentHex }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-950 hover:brightness-110 transition cursor-pointer shrink-0"
            >
              {searching ? (isJa ? '検索中' : 'Searching') : (isJa ? '検索' : 'Search')}
            </button>

            {/* Search Dropdown Results or Explicit 0-Results Message */}
            {(searchResults.length > 0 || (hasSearched && !searching && searchQuery.trim().length > 0)) && (
              <div
                className={`absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl border shadow-2xl overflow-hidden max-h-60 overflow-y-auto ${
                  isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-white/15 text-white'
                }`}
              >
                {searchResults.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs opacity-75">
                    {isJa
                      ? `「${searchQuery.trim()}」に一致する地点が見つかりません。別の表記（例: 横浜、京都）もお試しください。`
                      : `No locations found for "${searchQuery.trim()}". Try another city name.`}
                  </div>
                ) : (
                  searchResults.map((loc) => {
                    const alreadySaved = savedLocations.some((s) => s.id === loc.id);
                    return (
                      <div
                        key={loc.id}
                        onClick={() => {
                          setActiveLoc(loc);
                          setSearchResults([]);
                          setHasSearched(false);
                          setSearchQuery('');
                        }}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer border-b last:border-b-0 ${
                          isLight
                            ? 'hover:bg-slate-100 border-slate-100'
                            : 'hover:bg-white/10 border-white/5'
                        }`}
                      >
                        <div>
                          <div className="font-bold">{loc.name}</div>
                          {loc.region && <div className="text-[10px] opacity-60">{loc.region}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!alreadySaved) {
                              setSavedLocations((prev) => [...prev, loc]);
                            }
                            setActiveLoc(loc);
                            setSearchResults([]);
                            setHasSearched(false);
                            setSearchQuery('');
                          }}
                          style={
                            alreadySaved
                              ? undefined
                              : { backgroundColor: resolvedAccentHex, color: '#0f172a' }
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            alreadySaved ? 'bg-emerald-500/20 text-emerald-400' : ''
                          }`}
                        >
                          {alreadySaved ? (isJa ? '登録済み' : 'Saved') : (isJa ? '＋ 地点登録' : '+ Save')}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </form>

          {/* View Switcher & Server Update Indicator */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className={`flex p-0.5 rounded-xl border ${
                isLight ? 'bg-slate-100 border-slate-200' : 'bg-white/5 border-white/10'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveTab('forecast')}
                style={
                  activeTab === 'forecast'
                    ? { backgroundColor: resolvedAccentHex, color: '#0f172a' }
                    : undefined
                }
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeTab === 'forecast' ? '' : 'opacity-70 hover:opacity-100'
                }`}
              >
                {isJa ? '天気予報' : 'Forecast'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('radar')}
                style={
                  activeTab === 'radar'
                    ? { backgroundColor: resolvedAccentHex, color: '#0f172a' }
                    : undefined
                }
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeTab === 'radar' ? '' : 'opacity-70 hover:opacity-100'
                }`}
              >
                {isJa ? '雨雲レーダー・マップ' : 'Radar & Map'}
              </button>
            </div>

            {/* 3D Dynamic Sky Background Toggle */}
            <button
              type="button"
              onClick={() => setShow3dSky((v) => !v)}
              style={show3dSky ? { borderColor: resolvedAccentHex, color: resolvedAccentHex } : undefined}
              className={`px-2.5 py-1 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                show3dSky
                  ? 'bg-cyan-500/15 text-cyan-400 border-cyan-400/40 shadow-sm'
                  : isLight
                  ? 'bg-slate-100 border-slate-200 opacity-60 hover:opacity-100'
                  : 'bg-white/5 border-white/10 opacity-60 hover:opacity-100'
              }`}
              title={isJa ? '3D動的天空・気象背景の表示/非表示を切り替え' : 'Toggle 3D dynamic weather sky background'}
            >
              <span>{isJa ? `3D天球: ${show3dSky ? 'ON' : 'OFF'}` : `3D Sky: ${show3dSky ? 'ON' : 'OFF'}`}</span>
            </button>

            {show3dSky && (
              <>
                <select
                  value={skyConditionOverride}
                  onChange={(e) => setSkyConditionOverride(e.target.value as 'auto' | WeatherConditionKey)}
                  className={`px-2 py-1 rounded-xl border text-[11px] font-bold outline-none cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-800'
                      : 'bg-slate-900 border-white/15 text-white'
                  }`}
                  title={isJa ? '3D天球シミュレーション天候切り替え' : 'Switch 3D sky weather simulation'}
                >
                  <option value="auto">🔄 {isJa ? '現地の天候に連動' : 'Live Weather'} ({conditionKey})</option>
                  <option value="Sunny">☀️ {isJa ? '快晴' : 'Sunny'}</option>
                  <option value="Cloudy">☁️ {isJa ? '曇天' : 'Cloudy'}</option>
                  <option value="Rainy">🌧️ {isJa ? '雨' : 'Rainy'}</option>
                  <option value="Thunderstorm">⛈️ {isJa ? '雷雨' : 'Thunderstorm'}</option>
                  <option value="Snow">❄️ {isJa ? '雪' : 'Snow'}</option>
                  <option value="Aurora">🌌 {isJa ? 'オーロラ' : 'Aurora'}</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    setWiperActive(true);
                    setWiperSweepCount((c) => c + 1);
                  }}
                  className={`px-2 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition ${
                    wiperActive
                      ? 'bg-sky-500/15 text-sky-400 border-sky-400/30'
                      : isLight
                      ? 'bg-slate-100 border-slate-200 opacity-60'
                      : 'bg-white/5 border-white/10 opacity-60'
                  }`}
                  title={isJa ? 'クリックでフロントガラス・ワイパーを動作' : 'Trigger windshield wiper'}
                >
                  <span>🧹 {isJa ? 'ワイパー動作' : 'Wiper'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setUnit(unit === 'C' ? 'F' : 'C')}
              className={`px-2.5 py-1 rounded-xl border text-xs font-bold cursor-pointer ${
                isLight ? 'bg-slate-100 border-slate-200' : 'bg-white/5 border-white/10'
              }`}
            >
              °{unit}
            </button>

            <button
              type="button"
              onClick={() => fetchWeatherForLocation(activeLoc, true)}
              disabled={loading}
              className={`px-2.5 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer ${
                isLight ? 'bg-slate-100 border-slate-200' : 'bg-white/5 border-white/10 hover:bg-white/10'
              }`}
              title={isJa ? '5分ごとに自動更新されます（クリックで手動更新）' : 'Auto-refreshes every 5 min (click to refresh now)'}
            >
              <Icon name="RefreshCw" size={12} className={loading ? 'animate-spin' : ''} />
              <span>
                {isJa ? `${lastSyncStr} 更新 (次回 ${nextMin}:${nextSec})` : `Updated ${lastSyncStr} (Next ${nextMin}:${nextSec})`}
              </span>
            </button>
          </div>
        </div>

        {/* Registered Locations Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[11px] opacity-60 shrink-0 mr-1">{isJa ? '登録地点:' : 'Saved:'}</span>
          {savedLocations.map((loc) => {
            const isActive =
              loc.id === activeLoc.id ||
              (Math.abs(loc.lat - activeLoc.lat) < 0.02 && Math.abs(loc.lon - activeLoc.lon) < 0.02);
            return (
              <div
                key={loc.id}
                onClick={() => setActiveLoc(loc)}
                style={
                  isActive
                    ? { backgroundColor: resolvedAccentHex, color: '#0f172a' }
                    : undefined
                }
                className={`group flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                  isActive
                    ? 'shadow-sm'
                    : isLight
                    ? 'bg-slate-200/70 hover:bg-slate-300/70 text-slate-700'
                    : 'bg-white/5 hover:bg-white/10 text-white/80'
                }`}
              >
                <span>{loc.name}</span>
                {savedLocations.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => removeSavedLocation(loc.id, e)}
                    className={`opacity-50 hover:opacity-100 text-[10px] leading-none px-0.5 rounded cursor-pointer ${
                      isActive ? 'text-slate-900' : ''
                    }`}
                    title={isJa ? `${loc.name} を登録解除` : `Remove ${loc.name}`}
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}

          {!isLocationSaved && (
            <button
              type="button"
              onClick={toggleSaveActiveLocation}
              style={{ borderColor: resolvedAccentHex, color: resolvedAccentHex }}
              className="px-2.5 py-1 rounded-xl border text-xs font-bold shrink-0 cursor-pointer hover:bg-white/5"
            >
              {isJa ? `＋ 「${activeLoc.name}」を地点登録` : `+ Save "${activeLoc.name}"`}
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="relative flex-1 overflow-hidden">
        {/* 3D Dynamic Sky Background Layer */}
        {show3dSky && (
          <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
            <VintageAndroidWeatherSky
              condition={conditionKey}
              enableWiper={wiperActive}
              wiperSweepCount={wiperSweepCount}
              className="w-full h-full"
            />
          </div>
        )}

        <div className="relative z-10 h-full overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/20 backdrop-blur-md border border-rose-500/40 text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          {activeTab === 'forecast' ? (
            <>
              {/* Current Weather Summary Card */}
              <div
                className={`p-5 rounded-2xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${cardGlassClass}`}
              >
                <div className="flex items-center gap-4">
                  <div className="text-5xl select-none">{weather ? weather.icon : '⏳'}</div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold">{activeLoc.name}</h2>
                      {activeLoc.region && (
                        <span className="text-xs opacity-60">{activeLoc.region}</span>
                      )}
                      <button
                        type="button"
                        onClick={toggleSaveActiveLocation}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          isLocationSaved
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : 'border-current/25 opacity-75 hover:opacity-100'
                        }`}
                      >
                        {isLocationSaved ? (isJa ? '★ 登録地点' : '★ Saved') : (isJa ? '☆ 地点登録' : '☆ Save')}
                      </button>
                    </div>
                    <div className="text-sm opacity-85 mt-0.5">
                      {weather ? (
                        <>
                          {weather.condition} ・ {isJa ? '最高' : 'H'} {fmtTemp(weather.high)}°{unit} / {isJa ? '最低' : 'L'}{' '}
                          {fmtTemp(weather.low)}°{unit}
                        </>
                      ) : (
                        <span>{isJa ? '最新の気象データを取得中...' : 'Loading live weather data...'}</span>
                      )}
                    </div>
                    <div className="text-[11px] opacity-65 mt-1 font-mono">
                      {isJa
                        ? `緯度 ${activeLoc.lat.toFixed(2)}° / 経度 ${activeLoc.lon.toFixed(2)}° ・ 5分自動更新接続中`
                        : `Lat ${activeLoc.lat.toFixed(2)}° / Lon ${activeLoc.lon.toFixed(2)}° · 5-Min Auto Sync`}
                    </div>
                  </div>
                </div>

                <div className="flex items-baseline gap-2">
                  {weather ? (
                    <>
                      <span className="text-5xl font-black tracking-tight">
                        {fmtTemp(weather.temp)}°{unit}
                      </span>
                      <span className="text-xs opacity-70">
                        {isJa ? '体感' : 'Feels like'} {fmtTemp(weather.feelsLike)}°{unit}
                      </span>
                    </>
                  ) : (
                    <span className="text-2xl font-bold opacity-60 animate-pulse">
                      {isJa ? '読込中...' : 'Loading...'}
                    </span>
                  )}
                </div>
              </div>

              {/* Key Weather Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  {
                    label: isJa ? '湿度' : 'Humidity',
                    value: weather && Number.isFinite(weather.humidity) ? `${weather.humidity}%` : '—',
                    sub: isJa ? '相対湿度' : 'Relative',
                  },
                  {
                    label: isJa ? '風速' : 'Wind',
                    value: weather && Number.isFinite(weather.wind) ? `${weather.wind} km/h` : '—',
                    sub:
                      weather && Number.isFinite(weather.windDirection)
                        ? isJa
                          ? `風向 ${weather.windDirection}°`
                          : `Dir ${weather.windDirection}°`
                        : '—',
                  },
                  {
                    label: isJa ? '気圧' : 'Pressure',
                    value: weather && Number.isFinite(weather.pressure) ? `${weather.pressure} hPa` : '—',
                    sub: isJa ? '海面更正気圧' : 'Sea Level',
                  },
                  {
                    label: isJa ? '降水量' : 'Precipitation',
                    value:
                      weather && Number.isFinite(weather.precipitation)
                        ? `${weather.precipitation} mm`
                        : '—',
                    sub: isJa ? '直近1時間' : 'Last 1h',
                  },
                  {
                    label: isJa ? 'UV指数' : 'UV Index',
                    value: weather && Number.isFinite(weather.uvIndex) ? `${weather.uvIndex}` : '—',
                    sub:
                      weather && Number.isFinite(weather.uvIndex)
                        ? weather.uvIndex >= 6
                          ? isJa
                            ? '強い'
                            : 'High'
                          : isJa
                          ? '中程度'
                          : 'Moderate'
                        : '—',
                  },
                  {
                    label: isJa ? '日の出 / 日の入り' : 'Sunrise / Sunset',
                    value: weather ? weather.sunrise : '--:--',
                    sub: `${isJa ? '日没' : 'Sunset'} ${weather ? weather.sunset : '--:--'}`,
                  },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`p-3 rounded-xl border ${cardGlassClass}`}
                  >
                    <div className="text-[11px] opacity-65">{m.label}</div>
                    <div className="text-base font-bold mt-1">{m.value}</div>
                    <div className="text-[10px] opacity-55 mt-0.5">{m.sub}</div>
                  </div>
                ))}
              </div>

              {/* Hourly Forecast (24 Hours) */}
              <div className={`p-4 rounded-2xl border ${cardGlassClass}`}>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold">{isJa ? '時間ごとの天気予報 (24時間)' : 'Hourly Forecast (24h)'}</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('radar')}
                    style={{ color: resolvedAccentHex }}
                    className="text-xs font-bold hover:underline cursor-pointer"
                  >
                    {isJa ? '雨雲レーダーを見る →' : 'View Radar Map →'}
                  </button>
                </div>
                {Array.isArray(weather?.hourly) && weather.hourly.length > 0 ? (
                  <div className="flex gap-2.5 overflow-x-auto pb-2">
                    {weather.hourly.map((h, i) => (
                      <div
                        key={`${h.time}-${i}`}
                        className={`min-w-[74px] p-2.5 rounded-xl border flex flex-col items-center gap-1 shrink-0 ${
                          isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-black/35 border-white/10'
                        }`}
                      >
                        <span className="text-[11px] opacity-70 font-mono">{i === 0 ? (isJa ? '現在' : 'Now') : h.time}</span>
                        <span className="text-xl my-0.5">{h.icon}</span>
                        <span className="text-xs font-bold">
                          {fmtTemp(h.temp)}°{unit}
                        </span>
                        <span className="text-[10px] text-sky-400 font-mono">💧{h.precipProb}%</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs opacity-65">
                    {loading
                      ? isJa ? '時間別予報を取得中...' : 'Loading hourly forecast...'
                      : isJa ? '時間別予報データがありません' : 'Hourly forecast unavailable'}
                  </div>
                )}
              </div>

              {/* 7-Day Forecast */}
              <div className={`p-4 rounded-2xl border ${cardGlassClass}`}>
                <h3 className="text-xs font-bold mb-3">{isJa ? '週間天気予報 (7日間)' : '7-Day Forecast'}</h3>
                <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-white/10'}`}>
                  {(Array.isArray(weather?.daily) ? weather.daily : []).map((d) => (
                    <div key={d.date} className="py-2.5 flex items-center justify-between text-xs gap-3">
                      <div className="w-24 font-bold">
                        {d.day}{' '}
                        <span className="text-[10px] opacity-55 font-mono">{d.date.slice(5)}</span>
                      </div>
                      <div className="flex items-center gap-2 w-32">
                        <span className="text-lg">{d.icon}</span>
                        <span className="opacity-90 truncate">{d.condition}</span>
                      </div>
                      <div className="w-20 text-sky-400 font-mono text-[11px]">
                        {isJa ? '降水' : 'Rain'} {d.precipProb}%
                      </div>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="opacity-65">{fmtTemp(d.low)}°</span>
                        <div className={`w-20 h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/15'}`}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(25, (d.high - d.low) * 6))}%`,
                              backgroundColor: resolvedAccentHex,
                            }}
                          />
                        </div>
                        <span className="font-bold">{fmtTemp(d.high)}°</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            /* Rain Cloud Radar & Weather Map View */
            <div className="space-y-3">
              <div className={`p-4 rounded-2xl border space-y-3 ${cardGlassClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">
                      {isJa ? `${activeLoc.name} 周辺の雨雲レーダー・気象マップ` : `Precipitation Radar & Map — ${activeLoc.name}`}
                    </h3>
                    <p className="text-[11px] opacity-65">
                      {isJa
                        ? 'OpenStreetMap 地図タイル ＋ RainViewer 降水レーダー（ドラッグで移動・5分周期自動更新）'
                        : 'OpenStreetMap tiles + RainViewer precipitation radar (drag to pan, auto-refreshes every 5 min)'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showWindOverlay}
                        onChange={(e) => setShowWindOverlay(e.target.checked)}
                      />
                      <span>{isJa ? '風向・気象情報表示' : 'Show Weather HUD'}</span>
                    </label>
                    {(mapPanOffset.x !== 0 || mapPanOffset.y !== 0) && (
                      <button
                        type="button"
                        onClick={() => setMapPanOffset({ x: 0, y: 0 })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                      >
                        📍 {isJa ? '中心へ戻す' : 'Recenter'}
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMapZoom((z) => Math.max(4, z - 1))}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                      >
                        {isJa ? '－ 縮小' : '− Zoom Out'}
                      </button>
                      <span className="text-xs font-mono px-1.5">Zoom {mapZoom}</span>
                      <button
                        type="button"
                        onClick={() => setMapZoom((z) => Math.min(9, z + 1))}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                      >
                        {isJa ? '＋ 拡大' : '+ Zoom In'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Map Viewport (5x5 256px Tiles = 1280x1280 centered on location, supports pointer drag-to-pan) */}
                <div
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setMapDragging(true);
                    mapDragStartRef.current = {
                      startX: e.clientX,
                      startY: e.clientY,
                      baseX: mapPanOffset.x,
                      baseY: mapPanOffset.y,
                    };
                  }}
                  onPointerMove={(e) => {
                    if (!mapDragging) return;
                    const dx = Math.max(-256, Math.min(256, mapDragStartRef.current.baseX + (e.clientX - mapDragStartRef.current.startX)));
                    const dy = Math.max(-256, Math.min(256, mapDragStartRef.current.baseY + (e.clientY - mapDragStartRef.current.startY)));
                    setMapPanOffset({ x: dx, y: dy });
                  }}
                  onPointerUp={() => setMapDragging(false)}
                  onPointerCancel={() => setMapDragging(false)}
                  className={`weather-sky-preserve relative w-full h-[380px] rounded-2xl overflow-hidden border border-white/15 bg-slate-900 ${
                    mapDragging ? 'cursor-grabbing' : 'cursor-grab'
                  }`}
                >
                  <div
                    className="absolute"
                    style={{
                      width: 1280,
                      height: 1280,
                      left: `calc(50% - ${512 + tileGrid.offsetX - mapPanOffset.x}px)`,
                      top: `calc(50% - ${512 + tileGrid.offsetY - mapPanOffset.y}px)`,
                    }}
                  >
                    {tileGrid.tiles.map((t) => (
                      <React.Fragment key={`${t.z}-${t.x}-${t.y}`}>
                        {/* Base Map Tile */}
                        <img
                          src={`https://tile.openstreetmap.org/${t.z}/${t.x}/${t.y}.png`}
                          alt=""
                          draggable={false}
                          onError={(e) => {
                            e.currentTarget.style.visibility = 'hidden';
                          }}
                          className="absolute w-[256px] h-[256px] select-none pointer-events-none"
                          style={{
                            left: (t.dx + 2) * 256,
                            top: (t.dy + 2) * 256,
                            filter: isLight ? 'none' : 'invert(90%) hue-rotate(180deg) brightness(88%) contrast(92%)',
                          }}
                        />
                        {/* RainViewer Precipitation Radar Tile Overlay */}
                        {activeRadarFrame?.path && (
                          <img
                            src={`${radarHost}${activeRadarFrame.path}/256/${t.z}/${t.x}/${t.y}/2/1_1.png`}
                            alt=""
                            draggable={false}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="absolute w-[256px] h-[256px] select-none pointer-events-none transition-opacity duration-300"
                            style={{
                              left: (t.dx + 2) * 256,
                              top: (t.dy + 2) * 256,
                              opacity: radarOpacity,
                            }}
                          />
                        )}
                      </React.Fragment>
                    ))}
                  </div>

                  {/* Center Location Marker */}
                  <div
                    style={{
                      left: `calc(50% + ${mapPanOffset.x}px)`,
                      top: `calc(50% + ${mapPanOffset.y}px)`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center pointer-events-none"
                  >
                    <div
                      style={{ backgroundColor: resolvedAccentHex }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-bold text-slate-950 shadow-lg mb-1 whitespace-nowrap"
                    >
                      {weather
                        ? `${activeLoc.name} ${fmtTemp(weather.temp)}°${unit} (${weather.condition})`
                        : `${activeLoc.name} (${isJa ? '取得中...' : 'Loading...'})`}
                    </div>
                    <div
                      style={{ backgroundColor: resolvedAccentHex }}
                      className="w-3.5 h-3.5 rounded-full border-2 border-white shadow-md"
                    />
                  </div>

                  {/* Weather Telemetry HUD on Map */}
                  {showWindOverlay && (
                    <div className="weather-map-hud absolute top-3 left-3 z-20 p-3 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/15 text-white text-xs space-y-1 pointer-events-none">
                      <div className="font-bold flex items-center gap-1.5">
                        <span>
                          🌧️ {isJa ? '降水量' : 'Precip'}:{' '}
                          {weather && Number.isFinite(weather.precipitation)
                            ? `${weather.precipitation} mm/h`
                            : '—'}
                        </span>
                      </div>
                      <div className="opacity-85">
                        💨{' '}
                        {weather && Number.isFinite(weather.wind)
                          ? isJa
                            ? `風速: ${weather.wind} km/h (${Number.isFinite(weather.windDirection) ? `風向 ${weather.windDirection}°` : '風向 —'})`
                            : `Wind: ${weather.wind} km/h (${Number.isFinite(weather.windDirection) ? `Dir ${weather.windDirection}°` : 'Dir —'})`
                          : isJa
                          ? '風速: —'
                          : 'Wind: —'}
                      </div>
                      <div className="opacity-85">
                        💧{' '}
                        {weather
                          ? isJa
                            ? `湿度: ${Number.isFinite(weather.humidity) ? `${weather.humidity}%` : '—'} / 気圧: ${Number.isFinite(weather.pressure) ? `${weather.pressure} hPa` : '—'}`
                            : `Humidity: ${Number.isFinite(weather.humidity) ? `${weather.humidity}%` : '—'} / Pressure: ${Number.isFinite(weather.pressure) ? `${weather.pressure} hPa` : '—'}`
                          : isJa
                          ? '湿度: — / 気圧: —'
                          : 'Humidity: — / Pressure: —'}
                      </div>
                    </div>
                  )}

                  {/* Rain Intensity Legend */}
                  <div className="weather-map-hud absolute bottom-3 right-3 z-20 px-3 py-2 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/15 text-white text-[10px] flex items-center gap-2 pointer-events-none">
                    <span>{isJa ? '雨雲強度:' : 'Intensity:'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-sky-400/50">{isJa ? '弱' : 'Light'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/70">{isJa ? '中' : 'Mod'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/80">{isJa ? '強' : 'Heavy'}</span>
                    <span className="px-1.5 py-0.5 rounded bg-rose-600/90">{isJa ? '激しい雨' : 'Severe'}</span>
                  </div>
                </div>

                {/* Radar Timeline Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRadarPlaying(!radarPlaying)}
                      style={{ backgroundColor: resolvedAccentHex }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-950 cursor-pointer"
                    >
                      {radarPlaying ? (isJa ? '⏸ 一時停止' : '⏸ Pause') : (isJa ? '▶ 雨雲の動きを再生' : '▶ Play Radar')}
                    </button>
                    <span className="text-xs font-mono opacity-80">
                      {activeRadarFrame?.time
                        ? new Date(activeRadarFrame.time * 1000).toLocaleTimeString('ja-JP', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })
                        : (isJa ? '現在時刻' : 'Current')}
                    </span>
                  </div>

                  {radarFrames.length > 1 && (
                    <input
                      type="range"
                      min={0}
                      max={radarFrames.length - 1}
                      value={radarFrameIdx}
                      onChange={(e) => {
                        setRadarPlaying(false);
                        setRadarFrameIdx(Number(e.target.value));
                      }}
                      className="flex-1 min-w-[140px] cursor-pointer"
                    />
                  )}

                  <div className="flex items-center gap-2 text-xs">
                    <span className="opacity-65">{isJa ? 'レーダー透過度' : 'Opacity'}</span>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={radarOpacity}
                      onChange={(e) => setRadarOpacity(Number(e.target.value))}
                      className="w-24 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
