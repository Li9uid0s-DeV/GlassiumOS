/**
 * Multi-Source Weather Consensus Engine (気象マルチモデル・コンセンサス集計エンジン)
 * Fetches real weather forecasts from multiple meteorological agencies & sources:
 * 1. JMA (気象庁 高解像度モデル)
 * 2. ECMWF (欧州中期予報センター IFS)
 * 3. GFS (米国海洋大気庁 NOAA NCEP)
 * 4. DWD ICON (ドイツ気象局)
 * 5. Météo-France (フランス気象局 ARPEGE)
 * 6. wttr.in (グローバル大気観測)
 * 
 * Aggregates all model predictions and outputs the condition with the MOST votes (最頻出・コンセンサス予測)
 */

export type WeatherConditionKey = 'Sunny' | 'Cloudy' | 'Rainy' | 'Thunderstorm' | 'Snow' | 'Aurora' | 'Cosmic Dust';

export interface WeatherModelPrediction {
  sourceId: string;
  sourceName: string;
  agencyLabel: string;
  country: string;
  condition: WeatherConditionKey;
  conditionLabelJa: string;
  temp: number;
  high?: number;
  low?: number;
  humidity?: number;
  windSpeed?: number;
  pressure?: number;
  iconName: string;
  rawCode: number;
}

export interface WeatherConsensusResult {
  city: string;
  coords: { lat: number; lon: number };
  consensusCondition: WeatherConditionKey;
  consensusLabelJa: string;
  consensusIcon: string;
  consensusTemp: number;
  high: number;
  low: number;
  humidity: number;
  windSpeed: number;
  pressure: number;
  confidencePercent: number;
  voteTally: Record<WeatherConditionKey, number>;
  totalSourcesQueried: number;
  winningVoteCount: number;
  modelPredictions: WeatherModelPrediction[];
  updatedAt: string;
}

// Convert Open-Meteo WMO weather code to unified WeatherConditionKey
export function wmoCodeToCondition(code: number): { condition: WeatherConditionKey; labelJa: string; icon: string } {
  if (code === 0) {
    return { condition: 'Sunny', labelJa: '快晴', icon: 'Sun' };
  }
  if (code === 1 || code === 2) {
    return { condition: 'Sunny', labelJa: '晴れ / 薄曇り', icon: 'Sun' };
  }
  if (code === 3) {
    return { condition: 'Cloudy', labelJa: '曇り', icon: 'Cloud' };
  }
  if (code >= 45 && code <= 48) {
    return { condition: 'Cloudy', labelJa: '霧 / 靄', icon: 'Cloud' };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: 'Rainy', labelJa: '雨', icon: 'CloudRain' };
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return { condition: 'Snow', labelJa: '雪', icon: 'Sparkles' };
  }
  if (code >= 95 && code <= 99) {
    return { condition: 'Thunderstorm', labelJa: '雷雨', icon: 'Zap' };
  }
  return { condition: 'Cloudy', labelJa: '曇り', icon: 'Cloud' };
}

// Map city coordinates
export const CITY_COORDINATES: Record<
  string,
  {
    lat: number;
    lon: number;
    name: string;
    country: string;
    defaultCondition?: WeatherConditionKey;
    defaultTemp?: number;
  }
> = {
  tokyo: { lat: 35.6762, lon: 139.6503, name: 'Tokyo', country: 'Japan', defaultCondition: 'Sunny', defaultTemp: 21 },
  osaka: { lat: 34.6937, lon: 135.5023, name: 'Osaka', country: 'Japan', defaultCondition: 'Sunny', defaultTemp: 22 },
  sapporo: { lat: 43.0618, lon: 141.3545, name: 'Sapporo', country: 'Japan', defaultCondition: 'Snow', defaultTemp: -2 },
  fukuoka: { lat: 33.5904, lon: 130.4017, name: 'Fukuoka', country: 'Japan', defaultCondition: 'Cloudy', defaultTemp: 19 },
  newyork: { lat: 40.7128, lon: -74.006, name: 'New York', country: 'United States', defaultCondition: 'Cloudy', defaultTemp: 16 },
  london: { lat: 51.5074, lon: -0.1278, name: 'London', country: 'United Kingdom', defaultCondition: 'Rainy', defaultTemp: 14 },
  paris: { lat: 48.8566, lon: 2.3522, name: 'Paris', country: 'France', defaultCondition: 'Cloudy', defaultTemp: 17 },
  'neo-tokyo': { lat: 35.6895, lon: 139.6917, name: 'Neo-Tokyo', country: 'Cyber District', defaultCondition: 'Aurora', defaultTemp: 26 },
  neotokyo: { lat: 35.6895, lon: 139.6917, name: 'Neo-Tokyo', country: 'Cyber District', defaultCondition: 'Aurora', defaultTemp: 26 },
  gargantua: { lat: 64.1466, lon: -21.9426, name: 'Gargantua Colony', country: 'Deep Space Station', defaultCondition: 'Cosmic Dust', defaultTemp: 18 },
  gargantuacolony: { lat: 64.1466, lon: -21.9426, name: 'Gargantua Colony', country: 'Deep Space Station', defaultCondition: 'Cosmic Dust', defaultTemp: 18 },
};

function conditionToMeta(cond: WeatherConditionKey): { labelJa: string; icon: string; rawCode: number } {
  switch (cond) {
    case 'Sunny':
      return { labelJa: '快晴', icon: 'Sun', rawCode: 0 };
    case 'Cloudy':
      return { labelJa: '曇天', icon: 'Cloud', rawCode: 3 };
    case 'Rainy':
      return { labelJa: '降雨', icon: 'CloudRain', rawCode: 61 };
    case 'Thunderstorm':
      return { labelJa: '雷雨・嵐', icon: 'Zap', rawCode: 95 };
    case 'Snow':
      return { labelJa: '降雪・吹雪', icon: 'Sparkles', rawCode: 71 };
    case 'Aurora':
      return { labelJa: '磁気嵐・オーロラ', icon: 'Sparkles', rawCode: 96 };
    case 'Cosmic Dust':
      return { labelJa: '星間塵・重力レンズ', icon: 'Compass', rawCode: 45 };
  }
}

/**
 * Fetch weather from multiple forecast models, tally the votes, and return consensus.
 */
export async function fetchMultiSourceWeatherConsensus(
  cityIdOrName = 'tokyo',
  customLat?: number,
  customLon?: number
): Promise<WeatherConsensusResult> {
  const normKey = cityIdOrName.toLowerCase().replace(/[\s_-]+/g, '');
  const preset =
    CITY_COORDINATES[cityIdOrName.toLowerCase()] ||
    CITY_COORDINATES[normKey] || {
      lat: customLat ?? 35.6762,
      lon: customLon ?? 139.6503,
      name: cityIdOrName,
      country: 'Global',
      defaultCondition: 'Sunny' as WeatherConditionKey,
      defaultTemp: 20,
    };

  const lat = customLat ?? preset.lat;
  const lon = customLon ?? preset.lon;

  const predictions: WeatherModelPrediction[] = [];
  const isSciFiCity =
    preset.defaultCondition === 'Aurora' || preset.defaultCondition === 'Cosmic Dust';

  // Query Open-Meteo multi-model API for real Earth cities
  if (!isSciFiCity) {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,surface_pressure,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&models=jma_seamless,ecmwf_ifs025,gfs_seamless,dwd_icon,meteofrance_seamless&timezone=auto`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();

        const toFiniteNum = (val: unknown): number | undefined => {
          const n = typeof val === 'number' ? val : typeof val === 'string' && val.trim() !== '' ? Number(val) : Number.NaN;
          return Number.isFinite(n) ? n : undefined;
        };

        const modelConfigs = [
          {
            id: 'jma',
            name: 'JMA Seamless',
            agency: '気象庁',
            country: '日本',
            key: 'current_jma_seamless',
            dailyKey: 'daily_jma_seamless',
          },
          {
            id: 'ecmwf',
            name: 'ECMWF IFS',
            agency: '欧州中期予報センター',
            country: '欧州',
            key: 'current_ecmwf_ifs025',
            dailyKey: 'daily_ecmwf_ifs025',
          },
          {
            id: 'gfs',
            name: 'NOAA GFS',
            agency: '米国海洋大気庁',
            country: 'アメリカ',
            key: 'current_gfs_seamless',
            dailyKey: 'daily_gfs_seamless',
          },
          {
            id: 'dwd',
            name: 'DWD ICON',
            agency: 'ドイツ気象局',
            country: 'ドイツ',
            key: 'current_dwd_icon',
            dailyKey: 'daily_dwd_icon',
          },
          {
            id: 'meteofrance',
            name: 'Météo-France',
            agency: 'フランス気象局',
            country: 'フランス',
            key: 'current_meteofrance_seamless',
            dailyKey: 'daily_meteofrance_seamless',
          },
        ];

        for (const m of modelConfigs) {
          const mData = data[m.key] || data.current;
          const mDaily = data[m.dailyKey] || data.daily;
          if (!mData) continue;

          const tempVal = toFiniteNum(mData.temperature_2m ?? data.current?.temperature_2m);
          const rawCodeVal = toFiniteNum(mData.weather_code ?? data.current?.weather_code);
          if (tempVal === undefined || rawCodeVal === undefined) continue;

          const rawCode = Math.round(rawCodeVal);
          const { condition, labelJa, icon } = wmoCodeToCondition(rawCode);
          const humVal = toFiniteNum(mData.relative_humidity_2m ?? data.current?.relative_humidity_2m);
          const windVal = toFiniteNum(mData.wind_speed_10m ?? data.current?.wind_speed_10m);
          const pressVal = toFiniteNum(mData.surface_pressure ?? data.current?.surface_pressure);
          const highVal = toFiniteNum(mDaily?.temperature_2m_max?.[0] ?? data.daily?.temperature_2m_max?.[0]);
          const lowVal = toFiniteNum(mDaily?.temperature_2m_min?.[0] ?? data.daily?.temperature_2m_min?.[0]);

          predictions.push({
            sourceId: m.id,
            sourceName: m.name,
            agencyLabel: m.agency,
            country: m.country,
            condition,
            conditionLabelJa: labelJa,
            temp: Math.round(tempVal),
            high: highVal !== undefined ? Math.round(highVal) : undefined,
            low: lowVal !== undefined ? Math.round(lowVal) : undefined,
            humidity: humVal !== undefined ? Math.round(humVal) : undefined,
            windSpeed: windVal !== undefined ? Math.round(windVal * 10) / 10 : undefined,
            pressure: pressVal !== undefined ? Math.round(pressVal) : undefined,
            iconName: icon,
            rawCode,
          });
        }
      }
    } catch {
      // Open-Meteo multi-model request error, continue to fallback sources
    }

    // Query wttr.in as secondary independent data source
    try {
      const wttrUrl = `https://wttr.in/${encodeURIComponent(preset.name)}?format=j1`;
      const wttrRes = await fetch(wttrUrl, { signal: AbortSignal.timeout(3500) });
      if (wttrRes.ok) {
        const wttrData = await wttrRes.json();
        const current = wttrData.current_condition?.[0];
        const todayForecast = wttrData.weather?.[0];
        if (current) {
          const parsedTemp = Number(current.temp_C);
          if (Number.isFinite(parsedTemp)) {
            const desc = (current.weatherDesc?.[0]?.value || '').toLowerCase();
            let cond: WeatherConditionKey = 'Sunny';
            let lbl = '晴れ';
            let ic = 'Sun';

            if (desc.includes('thunder') || desc.includes('storm')) {
              cond = 'Thunderstorm';
              lbl = '雷雨';
              ic = 'Zap';
            } else if (desc.includes('rain') || desc.includes('drizzle') || desc.includes('shower')) {
              cond = 'Rainy';
              lbl = '雨';
              ic = 'CloudRain';
            } else if (desc.includes('snow') || desc.includes('ice') || desc.includes('sleet')) {
              cond = 'Snow';
              lbl = '雪';
              ic = 'Sparkles';
            } else if (desc.includes('cloud') || desc.includes('overcast') || desc.includes('fog')) {
              cond = 'Cloudy';
              lbl = '曇り';
              ic = 'Cloud';
            }

            const parsedHumidity = Number(current.humidity);
            const parsedWind = Number(current.windspeedKmph);
            const parsedPressure = Number(current.pressure);
            const parsedHigh = Number(todayForecast?.maxtempC);
            const parsedLow = Number(todayForecast?.mintempC);

            predictions.push({
              sourceId: 'wttr',
              sourceName: 'wttr.in Global Weather',
              agencyLabel: 'wttr.in / WMO グローバル大気観測網',
              country: 'グローバル',
              condition: cond,
              conditionLabelJa: lbl,
              temp: Math.round(parsedTemp),
              high: Number.isFinite(parsedHigh) ? Math.round(parsedHigh) : undefined,
              low: Number.isFinite(parsedLow) ? Math.round(parsedLow) : undefined,
              humidity: Number.isFinite(parsedHumidity) ? Math.round(parsedHumidity) : undefined,
              windSpeed: Number.isFinite(parsedWind) ? Math.round(parsedWind * 10) / 10 : undefined,
              pressure: Number.isFinite(parsedPressure) ? Math.round(parsedPressure) : undefined,
              iconName: ic,
              rawCode: 0,
            });
          }
        }
      }
    } catch {
      // wttr.in fallback ignored
    }
  }

  // Never fabricate meteorological agency forecasts when offline or when all upstream sources fail.
  // Return an explicit empty-source result so callers only display data from real fetched sources.
  const updatedAt24 = new Date().toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const tally: Record<WeatherConditionKey, number> = {
    Sunny: 0,
    Cloudy: 0,
    Rainy: 0,
    Thunderstorm: 0,
    Snow: 0,
    Aurora: 0,
    'Cosmic Dust': 0,
  };

  if (predictions.length === 0) {
    const fallbackCond: WeatherConditionKey = preset.defaultCondition || 'Cloudy';
    const fallbackMeta = conditionToMeta(fallbackCond);
    return {
      city: preset.name,
      coords: { lat, lon },
      consensusCondition: fallbackCond,
      consensusLabelJa: 'データ未取得',
      consensusIcon: fallbackMeta.icon,
      consensusTemp: Number.NaN,
      high: Number.NaN,
      low: Number.NaN,
      humidity: Number.NaN,
      windSpeed: Number.NaN,
      pressure: Number.NaN,
      confidencePercent: 0,
      voteTally: tally,
      totalSourcesQueried: 0,
      winningVoteCount: 0,
      modelPredictions: [],
      updatedAt: updatedAt24,
    };
  }

  // -------------------------------------------------------------------------
  // CONSENSUS CALCULATION (取得できた出典のみで多数決コンセンサスを集計)
  // -------------------------------------------------------------------------
  predictions.forEach((p) => {
    tally[p.condition] = (tally[p.condition] || 0) + 1;
  });

  // Pick condition with highest vote count among actually fetched sources
  let winner: WeatherConditionKey = predictions[0].condition;
  let maxVotes = -1;

  (Object.keys(tally) as WeatherConditionKey[]).forEach((cond) => {
    if (tally[cond] > maxVotes) {
      maxVotes = tally[cond];
      winner = cond;
    }
  });

  const confidence = Math.round((maxVotes / predictions.length) * 100);

  // Average real measured metrics across fetched predictions only (return NaN when unavailable; never fabricate constants)
  const averageOrNaN = (values: number[], decimals = 0): number => {
    const finite = values.filter((v) => Number.isFinite(v));
    if (finite.length === 0) return Number.NaN;
    const mean = finite.reduce((acc, v) => acc + v, 0) / finite.length;
    if (decimals <= 0) return Math.round(mean);
    const factor = Math.pow(10, decimals);
    return Math.round(mean * factor) / factor;
  };

  const avgTemp = averageOrNaN(predictions.map((p) => p.temp), 0);
  const avgHigh = averageOrNaN(
    predictions.map((p) => p.high).filter((v): v is number => typeof v === 'number'),
    0
  );
  const avgLow = averageOrNaN(
    predictions.map((p) => p.low).filter((v): v is number => typeof v === 'number'),
    0
  );
  const avgHumidity = averageOrNaN(
    predictions.map((p) => p.humidity).filter((v): v is number => typeof v === 'number'),
    0
  );
  const avgWindSpeed = averageOrNaN(
    predictions.map((p) => p.windSpeed).filter((v): v is number => typeof v === 'number'),
    1
  );
  const avgPressure = averageOrNaN(
    predictions.map((p) => p.pressure).filter((v): v is number => typeof v === 'number'),
    0
  );

  const metaWinner = conditionToMeta(winner);

  return {
    city: preset.name,
    coords: { lat, lon },
    consensusCondition: winner,
    consensusLabelJa: metaWinner.labelJa,
    consensusIcon: metaWinner.icon,
    consensusTemp: avgTemp,
    high: avgHigh,
    low: avgLow,
    humidity: avgHumidity,
    windSpeed: avgWindSpeed,
    pressure: avgPressure,
    confidencePercent: confidence,
    voteTally: tally,
    totalSourcesQueried: predictions.length,
    winningVoteCount: maxVotes,
    modelPredictions: predictions,
    updatedAt: updatedAt24,
  };
}
