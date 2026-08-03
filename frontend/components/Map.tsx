'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Place, Attraction } from '../types';

interface MapProps {
  lat: number;
  lon: number;
  hotels: Place[];
  restaurants: Place[];
  attractions: Attraction[];
  routeGeometry?: any;
}

// Custom SVG Icons helper to avoid default Leaflet asset resolver failures in Next.js
const createSVGIcon = (color: string) => {
  return L.divIcon({
    html: `
      <div style="filter: drop-shadow(0px 2px 4px rgba(0,0,0,0.3));">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${color}" width="28px" height="28px">
          <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
        </svg>
      </div>
    `,
    className: 'custom-leaflet-icon',
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28]
  });
};

export default function MapComponent({ lat, lon, hotels, restaurants, attractions, routeGeometry }: MapProps) {
  const mapRef = useRef<L.Map | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initialize Map instance if it does not exist
    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([lat, lon], 13);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(mapRef.current);
    } else {
      // Update map center if trip coordinates change
      mapRef.current.setView([lat, lon], 12);
      
      // Clear existing markers/polylines
      mapRef.current.eachLayer((layer) => {
        // Keep the tile layer
        if (layer instanceof L.TileLayer) return;
        mapRef.current?.removeLayer(layer);
      });
    }

    const map = mapRef.current;

    // 1. Add center marker
    L.marker([lat, lon], { icon: createSVGIcon('#3b82f6') })
      .bindPopup('<div style="font-weight:bold;color:#0f172a;">Trip Destination Center</div>')
      .addTo(map);

    // 2. Add Hotel markers (Blue-gray)
    hotels.forEach(h => {
      L.marker([h.lat, h.lon], { icon: createSVGIcon('#475569') })
        .bindPopup(`
          <div style="color:#0f172a; font-family: sans-serif;">
            <strong style="font-size:13px;">🏨 ${h.name}</strong>
            <p style="margin:4px 0 0 0;font-size:11px;color:#475569;">${h.address || 'Hotel Accommodation'}</p>
          </div>
        `)
        .addTo(map);
    });

    // 3. Add Restaurant markers (Rose/Orange)
    restaurants.forEach(r => {
      L.marker([r.lat, r.lon], { icon: createSVGIcon('#f43f5e') })
        .bindPopup(`
          <div style="color:#0f172a; font-family: sans-serif;">
            <strong style="font-size:13px;">🍴 ${r.name}</strong>
            <p style="margin:4px 0 0 0;font-size:11px;color:#475569;">${r.address || 'Restaurant'}</p>
          </div>
        `)
        .addTo(map);
    });

    // 4. Add Attraction markers (Emerald Green)
    attractions.forEach(a => {
      L.marker([a.lat, a.lon], { icon: createSVGIcon('#10b981') })
        .bindPopup(`
          <div style="color:#0f172a; font-family: sans-serif; max-width:200px;">
            <strong style="font-size:13px;">📍 ${a.name}</strong>
            <p style="margin:4px 0 0 0;font-size:11px;color:#475569;">${a.description ? a.description.substring(0, 80) + '...' : 'Attraction'}</p>
          </div>
        `)
        .addTo(map);
    });

    // 5. Draw route geometry if available
    if (routeGeometry) {
      try {
        const routeLayer = L.geoJSON(routeGeometry, {
          style: {
            color: '#2563eb',
            weight: 5,
            opacity: 0.8,
            dashArray: '2, 6'
          }
        }).addTo(map);
        
        // Auto fit map bounds to show full route
        const bounds = routeLayer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [50, 50] });
        }
      } catch (err) {
        console.error("Leaflet routing render error:", err);
      }
    }

    // Cleanup on unmount
    return () => {
      // We don't destroy the map immediately to allow tab switching persistence,
      // but if the component is fully unmounted, let's keep it safe.
    };
  }, [lat, lon, hotels, restaurants, attractions, routeGeometry]);

  return (
    <div className="w-full h-full relative" style={{ minHeight: '450px' }}>
      <div ref={containerRef} className="absolute inset-0 w-full h-full rounded-2xl overflow-hidden shadow-inner border border-white/5" />
    </div>
  );
}
