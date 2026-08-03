'use client';

import { useState, useEffect } from 'react';
import Image, { ImageProps } from 'next/image';
import { motion } from 'framer-motion';

interface ImageWithFallbackProps extends Omit<ImageProps, 'onError'> {
  fallbackSrc?: string;
}

export default function ImageWithFallback({
  src,
  alt,
  fallbackSrc = 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=800',
  ...props
}: ImageWithFallbackProps) {
  const [imgSrc, setImgSrc] = useState(src);
  const [loading, setLoading] = useState(true);

  // Sync state if source changes
  useEffect(() => {
    setImgSrc(src);
    setLoading(true);
  }, [src]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Loading Skeleton */}
      {loading && (
        <div className="absolute inset-0 bg-slate-900/90 shimmer z-10 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin opacity-45" />
        </div>
      )}
      
      {/* Framer Motion Wrapper for Entrance Animation */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: loading ? 0 : 1, scale: loading ? 0.96 : 1 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="w-full h-full relative"
      >
        <Image
          {...props}
          src={imgSrc || fallbackSrc}
          alt={alt || 'Travel Photo'}
          onLoad={() => setLoading(false)}
          onError={() => {
            setImgSrc(fallbackSrc);
            setLoading(false);
          }}
          className={`${props.className || ''}`}
        />
      </motion.div>
    </div>
  );
}
