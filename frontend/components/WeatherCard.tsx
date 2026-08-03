'use client';

import React from 'react';
import { CurrentWeatherData } from '../types/weather';
import { 
  Thermometer, Droplets, Wind, Sun, Moon, Eye, Gauge, Compass 
} from 'lucide-react';

interface WeatherCardProps {
  weather: CurrentWeatherData;
}

export default function WeatherCard({ weather }: WeatherCardProps) {
  return (
    <div className="glass p-6 rounded-3xl border border-white/10 flex flex-col lg:flex-row justify-between items-center gap-8 relative overflow-hidden backdrop-blur-xl">
      
      {/* Left side: Main Temperature & Description */}
      <div className="flex items-center space-x-6 w-full lg:w-auto">
        <div className="relative flex-shrink-0">
          {/* Weather Icon Overlay */}
          <div className="absolute inset-0 bg-accent-teal/10 rounded-full blur-xl" />
          <img 
            src={`https://openweathermap.org/img/wn/${weather.icon}@2x.png`} 
            alt={weather.condition}
            className="w-24 h-24 bg-white/10 backdrop-blur-md rounded-full border border-white/10 relative z-10"
          />
        </div>
        
        <div>
          <span className="text-[10px] text-accent-teal uppercase font-extrabold tracking-widest bg-accent-teal/10 border border-accent-teal/20 px-3 py-1 rounded-full">
            Current Weather
          </span>
          <h2 className="text-4xl md:text-5xl font-black text-white mt-2 font-display">
            {weather.temp}°C
          </h2>
          <p className="text-white/80 text-sm md:text-base font-light capitalize mt-1 flex items-center space-x-2">
            <span>{weather.cityName}</span>
            <span>•</span>
            <span className="text-accent-teal font-medium">{weather.condition}</span>
          </p>
        </div>
      </div>

      {/* Right side: Detailed Grid Information */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full lg:w-auto flex-grow">
        
        {/* Feels Like */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Thermometer className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Feels Like</span>
          <span className="text-sm font-bold text-white mt-1">{weather.feelsLike}°C</span>
        </div>

        {/* Humidity */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Droplets className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Humidity</span>
          <span className="text-sm font-bold text-white mt-1">{weather.humidity}%</span>
        </div>

        {/* Wind Speed */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Wind className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Wind Speed</span>
          <span className="text-sm font-bold text-white mt-1">{weather.windSpeed} km/h</span>
        </div>

        {/* Pressure */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Gauge className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Pressure</span>
          <span className="text-sm font-bold text-white mt-1">{weather.pressure} hPa</span>
        </div>

        {/* Visibility */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Eye className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Visibility</span>
          <span className="text-sm font-bold text-white mt-1">{weather.visibility} km</span>
        </div>

        {/* Sunrise */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Sun className="h-5 w-5 text-amber-500 mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Sunrise</span>
          <span className="text-sm font-bold text-white mt-1">{weather.sunrise}</span>
        </div>

        {/* Sunset */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Moon className="h-5 w-5 text-indigo-400 mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Sunset</span>
          <span className="text-sm font-bold text-white mt-1">{weather.sunset}</span>
        </div>

        {/* Destination */}
        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex flex-col items-center text-center">
          <Compass className="h-5 w-5 text-accent-teal mb-2" />
          <span className="text-[10px] text-white/50 uppercase font-semibold">Destination</span>
          <span className="text-sm font-bold text-white mt-1 truncate max-w-full" title={weather.cityName}>
            {weather.cityName}
          </span>
        </div>

      </div>

    </div>
  );
}
