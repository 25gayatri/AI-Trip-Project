'use client';

import React from 'react';
import { ForecastDayData } from '../types/weather';

interface WeatherForecastProps {
  forecast: ForecastDayData[];
}

export default function WeatherForecast({ forecast }: WeatherForecastProps) {
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-bold text-white/70 uppercase tracking-wider pl-1">
        5-Day Forecast
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
        {forecast.map((day, idx) => (
          <div 
            key={idx} 
            className="glass p-5 rounded-2xl border border-white/10 text-center flex flex-col justify-between h-52 backdrop-blur-xl hover:bg-white/12 transition-all duration-300"
          >
            <div>
              <p className="text-sm font-bold text-white leading-snug">{day.dayName}</p>
              <p className="text-[10px] text-white/50 mt-0.5">{day.date}</p>
            </div>
            
            <div className="relative my-2">
              <div className="absolute inset-0 bg-accent-teal/5 rounded-full blur-md" />
              <img 
                src={`https://openweathermap.org/img/wn/${day.icon}@2x.png`} 
                alt={day.description} 
                className="w-14 h-14 mx-auto bg-white/5 rounded-full border border-white/5 relative z-10"
              />
            </div>
            
            <div>
              <div className="flex items-center justify-center space-x-2.5">
                <span className="text-base font-bold text-white">{day.tempMax}°</span>
                <span className="text-sm text-white/45 font-medium">{day.tempMin}°</span>
              </div>
              <p className="text-[10px] text-white/75 capitalize truncate mt-1.5" title={day.description}>
                {day.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
