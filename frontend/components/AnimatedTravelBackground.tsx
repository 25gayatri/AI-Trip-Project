'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { MapPin, Plane } from 'lucide-react';

export default function AnimatedTravelBackground() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const particles = useMemo(() =>
    Array.from({ length: 15 }, () => ({
      left: 10 + Math.random() * 80,
      top: 10 + Math.random() * 80,
      delay: Math.random() * 5,
      duration: 10 + Math.random() * 10,
    })),
  []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0 bg-[#0b0f19]">
      {/* Soft Shifting Gradients (Mesh Glows) */}
      <motion.div
        animate={{
          x: [0, 60, -40, 0],
          y: [0, -80, 50, 0],
          scale: [1, 1.15, 0.9, 1],
        }}
        transition={{
          duration: 25,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="absolute top-[-10%] left-[-10%] w-[600px] h-[600px] rounded-full bg-teal-500/5 blur-[120px]"
      />
      <motion.div
        animate={{
          x: [0, -50, 70, 0],
          y: [0, 80, -60, 0],
          scale: [1, 0.9, 1.1, 1],
        }}
        transition={{
          duration: 28,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full bg-blue-500/5 blur-[120px]"
      />
      <motion.div
        animate={{
          x: [0, 40, -30, 0],
          y: [0, 50, -40, 0],
          scale: [1, 1.1, 0.95, 1],
        }}
        transition={{
          duration: 22,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className="absolute top-[30%] left-[40%] w-[450px] h-[450px] rounded-full bg-indigo-500/5 blur-[100px]"
      />

      {/* Moving Route Lines */}
      <svg className="absolute inset-0 w-full h-full opacity-15" xmlns="http://www.w3.org/2000/svg">
        {/* Route 1 */}
        <motion.path
          d="M -100,500 Q 300,300 600,450 T 1300,150 T 2000,300"
          fill="none"
          stroke="rgba(20, 184, 166, 0.4)"
          strokeWidth="2"
          strokeDasharray="8 8"
          animate={{ strokeDashoffset: [0, -100] }}
          transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
        />
        {/* Route 2 */}
        <motion.path
          d="M -50,200 Q 500,600 1000,350 T 2100,600"
          fill="none"
          stroke="rgba(59, 130, 246, 0.3)"
          strokeWidth="2"
          strokeDasharray="6 6"
          animate={{ strokeDashoffset: [0, 100] }}
          transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
        />
      </svg>

      {/* Animated Airplane */}
      <motion.div
        className="absolute text-teal-400/35"
        animate={{
          x: ["-10vw", "110vw"],
          y: ["75vh", "15vh"],
          rotate: [20, 15, 20],
        }}
        transition={{
          duration: 32,
          repeat: Infinity,
          ease: "linear",
        }}
      >
        <div className="relative">
          <Plane className="w-9 h-9 fill-teal-400/10" />
          {/* Plane vapor trail */}
          <div className="absolute right-full top-1/2 -translate-y-1/2 w-24 h-[1px] bg-gradient-to-l from-teal-400/30 to-transparent blur-[0.5px]" />
        </div>
      </motion.div>

      {/* Pulsing Location Pins */}
      {/* Pin 1 */}
      <div className="absolute top-[25%] left-[15%] flex flex-col items-center">
        <div className="relative">
          <motion.div
            animate={{ scale: [1, 2.2], opacity: [0.6, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeOut" }}
            className="absolute -inset-2.5 rounded-full bg-teal-500/20"
          />
          <MapPin className="w-5 h-5 text-teal-400/40" />
        </div>
      </div>

      {/* Pin 2 */}
      <div className="absolute top-[70%] left-[30%] flex flex-col items-center">
        <div className="relative">
          <motion.div
            animate={{ scale: [1, 2], opacity: [0.5, 0] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "easeOut", delay: 1 }}
            className="absolute -inset-2.5 rounded-full bg-blue-500/20"
          />
          <MapPin className="w-5 h-5 text-blue-400/40" />
        </div>
      </div>

      {/* Pin 3 */}
      <div className="absolute top-[40%] right-[15%] flex flex-col items-center">
        <div className="relative">
          <motion.div
            animate={{ scale: [1, 2.4], opacity: [0.5, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeOut", delay: 2 }}
            className="absolute -inset-2.5 rounded-full bg-indigo-500/20"
          />
          <MapPin className="w-5 h-5 text-indigo-400/40" />
        </div>
      </div>

      {/* Floating Clouds */}
      <motion.div
        animate={{ x: ["-10vw", "110vw"] }}
        transition={{ duration: 65, repeat: Infinity, ease: "linear" }}
        className="absolute top-[10%] text-white/5 opacity-40"
      >
        <svg width="120" height="80" viewBox="0 0 120 80" fill="currentColor">
          <path d="M100 50 a25 25 0 0 0 -22 -15 a35 35 0 0 0 -63 10 a20 20 0 0 0 5 39 h80 a20 20 0 0 0 0 -40 z" />
        </svg>
      </motion.div>

      <motion.div
        animate={{ x: ["110vw", "-10vw"] }}
        transition={{ duration: 80, repeat: Infinity, ease: "linear" }}
        className="absolute top-[55%] text-white/5 opacity-30"
      >
        <svg width="160" height="100" viewBox="0 0 120 80" fill="currentColor">
          <path d="M100 50 a25 25 0 0 0 -22 -15 a35 35 0 0 0 -63 10 a20 20 0 0 0 5 39 h80 a20 20 0 0 0 0 -40 z" />
        </svg>
      </motion.div>

      {/* Floating Particles */}
      {mounted && particles.map((p, i) => (
        <motion.div
          key={i}
          className="absolute w-1 h-1 bg-teal-400/20 rounded-full"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
          }}
          animate={{
            y: [0, -120],
            opacity: [0, 0.7, 0],
            scale: [0.8, 1.4, 0.8],
          }}
          transition={{
            duration: p.duration,
            repeat: Infinity,
            ease: "easeInOut",
            delay: p.delay,
          }}
        />
      ))}
    </div>
  );
}
