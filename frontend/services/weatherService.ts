import { WeatherResponse, CurrentWeatherData, ForecastDayData } from '../types/weather';

const API_KEY = process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY;

export class WeatherService {
  /**
   * Fetches weather data for a given city from OpenWeather API.
   * If API key is missing or calls fail, returns formatted mock data.
   */
  static async fetchWeather(cityName: string): Promise<WeatherResponse> {
    if (!API_KEY) {
      console.warn("OpenWeather API key is not configured. Falling back to local weather emulation.");
      return this.getMockWeatherData(cityName);
    }

    try {
      const currentUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(cityName)}&appid=${API_KEY}&units=metric`;
      const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(cityName)}&appid=${API_KEY}&units=metric`;

      const [currentRes, forecastRes] = await Promise.all([
        fetch(currentUrl),
        fetch(forecastUrl)
      ]);

      if (!currentRes.ok || !forecastRes.ok) {
        throw new Error(`Weather services returned error status. Current: ${currentRes.status}, Forecast: ${forecastRes.status}`);
      }

      const currentData = await currentRes.json();
      const forecastData = await forecastRes.json();

      // Format current weather data
      const formatTime = (timestamp: number) => {
        return new Date(timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      };

      const current: CurrentWeatherData = {
        cityName: currentData.name || cityName,
        temp: Math.round(currentData.main.temp),
        feelsLike: Math.round(currentData.main.feels_like),
        condition: currentData.weather[0]?.main || "Clear",
        icon: currentData.weather[0]?.icon || "01d",
        humidity: currentData.main.humidity,
        windSpeed: Math.round(currentData.wind.speed * 3.6), // Convert m/s to km/h
        pressure: currentData.main.pressure,
        visibility: Math.round(currentData.visibility / 1000), // Convert meters to km
        sunrise: formatTime(currentData.sys.sunrise),
        sunset: formatTime(currentData.sys.sunset),
      };

      // Process 3-hourly forecast lists into 5 daily summaries
      const dailyGroup: { [key: string]: any[] } = {};
      
      forecastData.list.forEach((item: any) => {
        const dateKey = item.dt_txt.split(" ")[0]; // "YYYY-MM-DD"
        if (!dailyGroup[dateKey]) {
          dailyGroup[dateKey] = [];
        }
        dailyGroup[dateKey].push(item);
      });
      
      return this.processForecast(dailyGroup, current);
    } catch (error) {
      console.error("Failed to fetch from OpenWeather API, using mock fallback:", error);
      return this.getMockWeatherData(cityName);
    }
  }

  private static processForecast(dailyGroup: { [key: string]: any[] }, current: CurrentWeatherData): WeatherResponse {
    const forecast: ForecastDayData[] = [];
    const sortedKeys = Object.keys(dailyGroup).sort();

    // Map next 5 days
    sortedKeys.slice(0, 5).forEach((dateStr) => {
      const dayItems = dailyGroup[dateStr];
      const temps = dayItems.map(item => item.main.temp);
      const tempMin = Math.round(Math.min(...temps));
      const tempMax = Math.round(Math.max(...temps));

      // Use midday item (approx 12:00:00) for condition/icon, or fallback to first item
      const midDayItem = dayItems.find(item => item.dt_txt.includes("12:00:00")) || dayItems[Math.floor(dayItems.length / 2)] || dayItems[0];
      const mainWeather = midDayItem.weather[0] || { description: "clear sky", icon: "01d" };

      const dateObj = new Date(dateStr);
      const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

      forecast.push({
        date: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayName,
        tempMin,
        tempMax,
        description: mainWeather.description,
        icon: mainWeather.icon
      });
    });

    return { current, forecast };
  }

  private static getMockWeatherData(cityName: string): WeatherResponse {
    const current: CurrentWeatherData = {
      cityName: cityName,
      temp: 28,
      feelsLike: 30,
      condition: "Partly Cloudy",
      icon: "03d",
      humidity: 65,
      windSpeed: 14,
      pressure: 1012,
      visibility: 10,
      sunrise: "06:05 AM",
      sunset: "06:45 PM",
    };

    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const todayIndex = new Date().getDay();

    const forecast: ForecastDayData[] = Array.from({ length: 5 }).map((_, i) => {
      const date = new Date();
      date.setDate(date.getDate() + i);
      const dayName = days[(todayIndex + i) % 7];
      return {
        date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayName,
        tempMin: 22 + (i % 2),
        tempMax: 29 + (i % 3),
        description: i % 2 === 0 ? "scattered clouds" : "light rain",
        icon: i % 2 === 0 ? "02d" : "10d"
      };
    });

    return { current, forecast };
  }
}
