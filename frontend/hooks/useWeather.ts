import { useState, useEffect, useRef } from 'react';
import { WeatherResponse } from '../types/weather';
import { WeatherService } from '../services/weatherService';
import { api } from '../services/api';

// Module-level in-memory cache to avoid duplicate API calls
const weatherCache: { [key: string]: { data: WeatherResponse; timestamp: number } } = {};
const CACHE_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes cache lifetime

export function useWeather(cityName: string, tripId?: string) {
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!cityName && !tripId) return;

    let isMounted = true;
    const cacheKey = tripId ? `trip:${tripId}` : cityName.toLowerCase().trim();

    const fetchWeather = async () => {
      // Check cache first
      const cached = weatherCache[cacheKey];
      const now = Date.now();

      if (cached && now - cached.timestamp < CACHE_EXPIRY_MS) {
        setWeather(cached.data);
        return;
      }

      setLoading(true);
      setError('');

      try {
        let data: WeatherResponse;
        if (tripId) {
          try {
            console.log(`[useWeather] Fetching weather from backend for tripId: ${tripId}`);
            const backendData = await api.getWeather(tripId);
            if (!backendData) {
              throw new Error("Weather unavailable.");
            }
            data = mapBackendWeatherToFrontend(backendData, cityName);
          } catch (backendErr: any) {
            console.warn("Backend weather fetch failed, falling back to frontend WeatherService:", backendErr);
            if (!cityName) {
              throw new Error("Coordinates or city name missing.");
            }
            // Fall back to direct OpenWeather or mock via WeatherService
            data = await WeatherService.fetchWeather(cityName);
          }
        } else {
          if (!cityName) {
            throw new Error("Coordinates or city name missing.");
          }
          data = await WeatherService.fetchWeather(cityName);
        }

        if (isMounted) {
          setWeather(data);
          // Store in cache
          weatherCache[cacheKey] = {
            data,
            timestamp: now
          };
        }
      } catch (err: any) {
        if (isMounted) {
          setError('Weather information is currently unavailable.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchWeather();

    return () => {
      isMounted = false;
    };
  }, [cityName, tripId]);

  return { weather, loading, error };
}

function mapBackendWeatherToFrontend(data: any, cityName: string): WeatherResponse {
  const current = data.current || {};
  const forecastList = data.forecast || [];

  const formatTime = (timestamp: any) => {
    if (!timestamp) return "--:--";
    if (typeof timestamp === 'number') {
      return new Date(timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return String(timestamp);
  };

  return {
    current: {
      cityName: current.city_name || current.cityName || cityName || "Destination",
      temp: Math.round(current.temp ?? 28),
      feelsLike: Math.round(current.feels_like ?? current.feelsLike ?? current.temp ?? 28),
      condition: current.condition || current.description || "Clear",
      icon: current.icon || "01d",
      humidity: current.humidity ?? 65,
      windSpeed: Math.round((current.wind_speed ?? current.windSpeed ?? 5) * 3.6), // Convert m/s to km/h
      pressure: current.pressure ?? 1012,
      visibility: Math.round((current.visibility ?? 10000) / 1000), // Convert m to km
      sunrise: formatTime(current.sunrise),
      sunset: formatTime(current.sunset),
    },
    forecast: forecastList.map((f: any) => ({
      date: f.short_date || f.date || "",
      dayName: f.day || f.dayName || "",
      tempMin: Math.round(f.temp_min ?? f.tempMin ?? (f.temp ? f.temp - 2 : 22)),
      tempMax: Math.round(f.temp_max ?? f.tempMax ?? (f.temp ? f.temp + 2 : 29)),
      description: f.description || "clear sky",
      icon: f.icon || "01d"
    }))
  };
}
