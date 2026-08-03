'use client';

import React from 'react';
import { motion, HTMLMotionProps } from 'framer-motion';

interface GlassCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  hoverEffect?: boolean;
  delay?: number;
}

export default function GlassCard({
  children,
  className = '',
  hoverEffect = true,
  delay = 0,
  ...props
}: GlassCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-50px' }}
      transition={{
        duration: 0.6,
        delay: delay,
        ease: [0.16, 1, 0.3, 1] // Custom easeOutExpo
      }}
      whileHover={hoverEffect ? {
        y: -6,
        transition: { duration: 0.3, ease: 'easeOut' }
      } : undefined}
      className={`bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl shadow-xl p-6 ${
        hoverEffect ? 'hover:bg-white/15 hover:border-white/30 hover:shadow-2xl transition-all duration-300' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}
