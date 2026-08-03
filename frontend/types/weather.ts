export interface CurrentWeatherData {
  cityName: string;
  temp: number;
  feelsLike: number;
  condition: string;
  icon: string;
  humidity: number;
  windSpeed: number;
  pressure: number;
  visibility: number;
  sunrise: string; // Formatted time
  sunset: string;  // Formatted time
}

export interface ForecastDayData {
  date: string;
  dayName: string;
  tempMin: number;
  tempMax: number;
  description: string;
  icon: string;
}

export interface WeatherResponse {
  current: CurrentWeatherData;
  forecast: ForecastDayData[];
}
