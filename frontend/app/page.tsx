'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { motion, useScroll, useTransform, useMotionValueEvent } from 'framer-motion';
import { Compass, Sparkles, Map, IndianRupee, ArrowRight, Sun, Moon, MapPin, Heart } from 'lucide-react';
import GlassCard from '../components/GlassCard';
import { api } from '../services/api';

export default function LandingPage() {
  const [isLight, setIsLight] = useState(false);
  const [likedDestinations, setLikedDestinations] = useState<Record<number, boolean>>({});
  
  // Dynamic images via Pexels API
  const [heroImage, setHeroImage] = useState('https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=2000&auto=format&fit=crop');
  const [destImages, setDestImages] = useState<Record<string, string>>({
    "Paris, France": "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop",
    "Kyoto, Japan": "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop",
    "Santorini, Greece": "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop",
    "Bali, Indonesia": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop"
  });
  
  const heroRef = useRef<HTMLDivElement>(null);
  
  const { scrollY } = useScroll();
  
  // Parallax scroll effect for hero background
  const bgY = useTransform(scrollY, [0, 800], [0, 280]);

  // Framer motion scroll-driven navbar states
  const [navbarBg, setNavbarBg] = useState("rgba(11, 15, 25, 0)");
  const [navbarBorder, setNavbarBorder] = useState("rgba(255, 255, 255, 0)");

  useMotionValueEvent(scrollY, "change", (latest) => {
    if (latest > 50) {
      setNavbarBg(isLight ? "rgba(255, 255, 255, 0.9)" : "rgba(11, 15, 25, 0.9)");
      setNavbarBorder(isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.12)");
    } else {
      setNavbarBg(isLight ? "rgba(255, 255, 255, 0)" : "rgba(11, 15, 25, 0)");
      setNavbarBorder("rgba(255, 255, 255, 0)");
    }
  });

  const destinations = [
    {
      title: "Eiffel Tower Romantic Getaway",
      location: "Paris, France",
      image: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop",
      tag: "Romantic"
    },
    {
      title: "Bamboo Forests & Kyoto Shrines",
      location: "Kyoto, Japan",
      image: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop",
      tag: "Cultural"
    },
    {
      title: "Santorini Sunset & Blue Domes",
      location: "Santorini, Greece",
      image: "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop",
      tag: "Scenic"
    },
    {
      title: "Tropical Beaches & Island Temples",
      location: "Bali, Indonesia",
      image: "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop",
      tag: "Adventure"
    }
  ];



  useEffect(() => {
    // Check initial class
    setIsLight(document.documentElement.classList.contains('light-theme'));

    // 1. Fetch & Cache Hero background image (search query: "aerial coastline sunset ocean cliffs")
    const fetchHeroImage = async () => {
      try {
        const CACHE_KEY = "tripsy_hero_image_url";
        const CACHE_TIME_KEY = "tripsy_hero_image_timestamp";
        const cachedUrl = localStorage.getItem(CACHE_KEY);
        const cachedTime = localStorage.getItem(CACHE_TIME_KEY);
        
        const now = Date.now();
        const oneDay = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

        if (cachedUrl && cachedTime && (now - Number(cachedTime) < oneDay)) {
          setHeroImage(cachedUrl);
          return;
        }

        // Cache miss or expired -> Fetch fresh image from backend Pexels-priority endpoint
        const res = await api.getDestinationImages("aerial coastline sunset ocean cliffs");
        const freshUrl = res.url || res.heroImage;
        if (freshUrl) {
          setHeroImage(freshUrl);
          localStorage.setItem(CACHE_KEY, freshUrl);
          localStorage.setItem(CACHE_TIME_KEY, String(now));
        }
      } catch (err) {
        console.error("[Hero Image Fetch] Error:", err);
      }
    };

    // 2. Fetch Popular Destinations images (Paris, Kyoto, Santorini, Bali)
    const fetchDestinationImages = async () => {
      const destNames = ["Paris", "Kyoto", "Santorini", "Bali"];
      const mappingKeys = {
        "Paris": "Paris, France",
        "Kyoto": "Kyoto, Japan",
        "Santorini": "Santorini, Greece",
        "Bali": "Bali, Indonesia"
      };

      destNames.forEach(async (name) => {
        try {
          const res = await api.getDestinationImages(name);
          const freshUrl = res.url || res.heroImage;
          if (freshUrl) {
            setDestImages(prev => ({
              ...prev,
              [mappingKeys[name as keyof typeof mappingKeys]]: freshUrl
            }));
          }
        } catch (err) {
          console.error(`[Destination Image Fetch] Error for ${name}:`, err);
        }
      });
    };

    fetchHeroImage();
    fetchDestinationImages();
  }, []);

  const toggleTheme = () => {
    if (isLight) {
      document.documentElement.classList.remove('light-theme');
      localStorage.setItem('theme', 'dark');
      setIsLight(false);
    } else {
      document.documentElement.classList.add('light-theme');
      localStorage.setItem('theme', 'light');
      setIsLight(true);
    }
  };

  const toggleLike = (e: React.MouseEvent, idx: number) => {
    e.preventDefault();
    e.stopPropagation();
    setLikedDestinations(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col justify-between bg-[#0b0f19] text-[#f8fafc] light-theme:bg-slate-50 light-theme:text-slate-900 transition-colors duration-300">
      
      {/* Sticky Navbar with Scroll-driven Opacity/Border Transitions */}
      <motion.header 
        style={{
          backgroundColor: navbarBg,
          borderBottomColor: navbarBorder,
        }}
        className="fixed top-0 left-0 right-0 z-50 px-6 py-4 flex justify-between items-center w-full border-b backdrop-blur-md transition-all duration-300"
      >
        <div className="max-w-7xl mx-auto w-full flex justify-between items-center">
          <Link href="/" className="flex items-center space-x-2 text-xl font-extrabold tracking-tight text-white light-theme:text-slate-900">
            <Compass className="h-6 w-6 text-accent-teal" />
            <span className="bg-gradient-to-r from-accent-teal via-teal-300 to-emerald-400 bg-clip-text text-transparent">
              Tripsy
            </span>
          </Link>
          <div className="flex items-center space-x-4">
            <button
              onClick={toggleTheme}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-accent-teal transition-all duration-300"
              aria-label="Toggle Theme"
            >
              {isLight ? <Moon className="h-5 w-5 text-slate-800" /> : <Sun className="h-5 w-5 text-white" />}
            </button>
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-full text-sm font-semibold border border-white/25 text-white light-theme:text-slate-700 light-theme:border-slate-300 hover:bg-white/10 light-theme:hover:bg-slate-100 transition-all duration-300"
            >
              Login
            </Link>
            <Link
              href="/register"
              className="px-5 py-2.5 rounded-full text-sm font-semibold bg-white text-black hover:bg-slate-200 transition-all duration-300 shadow-lg shadow-white/10 hover:scale-105"
            >
              Register
            </Link>
          </div>
        </div>
      </motion.header>

      {/* Hero Full-bleed Section */}
      <div ref={heroRef} className="relative h-screen w-full flex items-center justify-center overflow-hidden">
        {/* Parallax Background Photo with Ken Burns Zoom Effect */}
        <motion.div 
          className="absolute inset-0 z-0 bg-cover bg-center"
          style={{ 
            backgroundImage: `url(${heroImage})`,
            y: bgY
          }}
          animate={{ scale: [1, 1.08, 1] }}
          transition={{ duration: 25, repeat: Infinity, ease: "linear" }}
        />
        {/* Dark Vignette/Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/45 to-black/65 z-10" />

        {/* Hero Content */}
        <div className="relative z-20 text-center px-6 max-w-5xl mx-auto flex flex-col items-center">
          
          {/* Badge with gentel float + bounce */}
          <motion.div 
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: [0, -6, 0], scale: 1 }}
            transition={{ 
              opacity: { duration: 0.8 },
              scale: { duration: 0.8 },
              y: { duration: 3.5, repeat: Infinity, ease: "easeInOut" }
            }}
            className="inline-flex items-center space-x-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs text-accent-teal mb-6 font-semibold shadow-2xl"
          >
            <Sparkles className="h-4 w-4 animate-pulse text-accent-teal" />
            <span className="text-white">Generative AI-Powered Travel Assistant</span>
          </motion.div>

          {/* Dribbble Editorial Headline with staggered lines */}
          <motion.h1 
            variants={{
              hidden: {},
              visible: {
                transition: {
                  staggerChildren: 0.35
                }
              }
            }}
            initial="hidden"
            animate="visible"
            className="text-5xl md:text-7xl font-bold tracking-tight text-white mb-6 leading-none font-display uppercase"
          >
            <motion.span className="block mb-2" variants={{ hidden: { opacity: 0, y: 25 }, visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: "easeOut" } } }}>
              Navigate Your Next Adventure with
            </motion.span>{" "}
            <motion.span 
              className="bg-gradient-to-r from-accent-teal via-teal-300 to-emerald-400 bg-clip-text text-transparent block" 
              variants={{ hidden: { opacity: 0, y: 25 }, visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: "easeOut" } } }}
            >
              AI Intelligence
            </motion.span>
          </motion.h1>

          {/* Subheading */}
          <motion.p 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.5 }}
            className="text-lg md:text-xl text-white/80 max-w-2xl mb-10 leading-relaxed font-light"
          >
            Create structured day-wise itineraries, cache local recommendations, track group expenses with multi-payer splits, and calculate optimized settlements instantly.
          </motion.p>

          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.9 }}
            className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4 w-full justify-center"
          >
            <Link
              href="/register"
              className="group inline-flex items-center justify-center space-x-2 px-8 py-3.5 rounded-full bg-white text-black font-semibold shadow-2xl hover:scale-105 transition-all duration-300"
            >
              <span>Start Planning Free</span>
              <ArrowRight className="h-5 w-5 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center px-8 py-3.5 rounded-full border border-white/20 text-white bg-white/10 backdrop-blur-md hover:bg-white/20 font-semibold transition-all duration-300"
            >
              Explore Dashboard
            </Link>
          </motion.div>
        </div>
      </div>

      {/* Main Content Sections (Features & Destinations) */}
      <main className="relative z-20 flex-grow max-w-7xl mx-auto w-full px-6 py-24 space-y-32">
        
        {/* Features Section with Backdrop Image to pop glassmorphism */}
        <section className="relative rounded-3xl overflow-hidden py-20 px-6 md:px-12 border border-white/10 shadow-2xl">
          <div 
            className="absolute inset-0 z-0 bg-cover bg-center brightness-50"
            style={{ backgroundImage: `url('https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0b0f19]/80 via-black/90 to-[#0b0f19]/80 z-10" />

          {/* Background Glow Meshes */}
          <div className="glow-mesh glow-teal top-[-50px] left-[20%] z-15" />
          <div className="glow-mesh glow-blue bottom-[-50px] right-[20%] z-15" />

          <div className="relative z-20 space-y-16">
            <div className="text-center max-w-2xl mx-auto space-y-4">
              <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight font-display bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
                Complete Travel Suite
              </h2>
              <p className="text-slate-300 text-base md:text-lg">
                Unlock a unified set of AI-driven capabilities to make your next group or solo expedition completely frictionless.
              </p>
            </div>

            <motion.div 
              className="grid md:grid-cols-3 gap-8"
            >
              {/* Itineraries Card */}
              <GlassCard 
                delay={0.1}
                initial={{ opacity: 0, y: 30, scale: 0.96 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, margin: "-50px" }}
                whileHover={{ y: -6, scale: 1.01, boxShadow: "0 20px 30px rgba(20, 184, 166, 0.18)" }}
                className="group flex flex-col items-start border border-white/20 bg-white/10 backdrop-blur-xl rounded-2xl shadow-xl p-6 hover:bg-white/15 transition-all duration-300"
              >
                <div className="h-14 w-14 rounded-full bg-white/20 backdrop-blur flex items-center justify-center mb-6 text-accent-teal shadow-lg group-hover:scale-110 transition-transform duration-300">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-white">AI Daily Itineraries</h3>
                <p className="text-white/70 text-sm leading-relaxed mb-4">
                  Personalized travel guides generated by Gemini 1.5 Flash tailored to your budget, group size, attractions, and timeline.
                </p>
                <span className="text-xs font-semibold text-accent-teal/80">LLM Generation Caching</span>
              </GlassCard>

              {/* Location Card */}
              <GlassCard 
                delay={0.25}
                initial={{ opacity: 0, y: 30, scale: 0.96 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, margin: "-50px" }}
                whileHover={{ y: -6, scale: 1.01, boxShadow: "0 20px 30px rgba(56, 189, 248, 0.18)" }}
                className="group flex flex-col items-start border border-white/20 bg-white/10 backdrop-blur-xl rounded-2xl shadow-xl p-6 hover:bg-white/15 transition-all duration-300"
              >
                <div className="h-14 w-14 rounded-full bg-white/20 backdrop-blur flex items-center justify-center mb-6 text-accent-teal shadow-lg group-hover:scale-110 transition-transform duration-300">
                  <Map className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-white">Location Explorer</h3>
                <p className="text-white/70 text-sm leading-relaxed mb-4">
                  Explore local hotels, catering hotspots, emergency units, and weather forecasts with cached interactive mapping.
                </p>
                <span className="text-xs font-semibold text-accent-teal/80">Geoapify & OpenTripMap APIs</span>
              </GlassCard>

              {/* Bill Splitting Card */}
              <GlassCard 
                delay={0.4}
                initial={{ opacity: 0, y: 30, scale: 0.96 }}
                whileInView={{ opacity: 1, y: 0, scale: 1 }}
                viewport={{ once: true, margin: "-50px" }}
                whileHover={{ y: -6, scale: 1.01, boxShadow: "0 20px 30px rgba(16, 185, 129, 0.18)" }}
                className="group flex flex-col items-start border border-white/20 bg-white/10 backdrop-blur-xl rounded-2xl shadow-xl p-6 hover:bg-white/15 transition-all duration-300"
              >
                <div className="h-14 w-14 rounded-full bg-white/20 backdrop-blur flex items-center justify-center mb-6 text-accent-teal shadow-lg group-hover:scale-110 transition-transform duration-300">
                  <IndianRupee className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold mb-3 text-white">Smart Bill Splitting</h3>
                <p className="text-white/70 text-sm leading-relaxed mb-4">
                  Split complex group bills with multi-payer support and partial participation. Settle debts in minimum transactions.
                </p>
                <span className="text-xs font-semibold text-accent-teal/80">Minimized Debts Algorithm</span>
              </GlassCard>
            </motion.div>
          </div>
        </section>



        {/* Gallery / Destination Section */}
        <section className="space-y-16">
          <div className="text-center max-w-2xl mx-auto space-y-4">
            <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight font-display bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent light-theme:from-slate-900 light-theme:to-slate-600">
              Popular Destinations
            </h2>
            <p className="text-slate-400 text-base md:text-lg">
              Get inspired by curated spots from around the globe, mapped out and ready to plan with Tripsy.
            </p>
          </div>

          <motion.div 
            variants={{
              hidden: {},
              visible: {
                transition: {
                  staggerChildren: 0.15
                }
              }
            }}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-50px" }}
            className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6"
          >
            {destinations.map((dest, idx) => (
              <motion.div
                key={idx}
                variants={{
                  hidden: { opacity: 0, y: 30, scale: 0.95 },
                  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: "easeOut" } }
                }}
                whileHover={{ y: -6, boxShadow: "0 20px 40px rgba(0, 0, 0, 0.4)" }}
                className="group relative h-96 rounded-3xl overflow-hidden cursor-pointer border border-white/10 shadow-xl bg-slate-900"
              >
                {/* Save Heart Button (Interactive Local State) */}
                <button
                  onClick={(e) => toggleLike(e, idx)}
                  className="absolute top-4 right-4 z-20 p-2.5 rounded-full bg-black/40 backdrop-blur-md border border-white/15 hover:bg-black/60 opacity-40 group-hover:opacity-100 transition-all duration-300"
                  aria-label="Save Destination"
                >
                  <Heart
                    className={`h-4.5 w-4.5 transition-colors duration-300 ${
                      likedDestinations[idx] ? 'text-accent-teal fill-accent-teal' : 'text-white/70 hover:text-white'
                    }`}
                  />
                </button>

                {/* Background Image Container with Zoom Effect */}
                <div className="absolute inset-0 z-0 overflow-hidden w-full h-full">
                  <div 
                    className="w-full h-full bg-cover bg-center transition-transform duration-700 ease-out group-hover:scale-108"
                    style={{ backgroundImage: `url(${destImages[dest.location] || dest.image})` }}
                  />
                </div>
                
                {/* Bottom Overlay Gradient */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-10 transition-opacity duration-300 group-hover:from-black/95" />
                
                {/* Tag Badge */}
                <span className="absolute top-4 left-4 z-20 px-3 py-1 text-[10px] font-bold uppercase tracking-wider bg-white/10 backdrop-blur-md border border-white/20 text-white rounded-full">
                  {dest.tag}
                </span>

                {/* Content Overlay */}
                <div className="absolute bottom-0 inset-x-0 p-6 z-20 flex flex-col justify-end text-white space-y-2">
                  <span className="text-[10px] font-semibold text-accent-teal flex items-center space-x-1">
                    <MapPin className="h-3 w-3" />
                    <span>{dest.location}</span>
                  </span>
                  <h3 className="text-xl font-bold tracking-tight leading-snug group-hover:text-accent-teal transition-colors duration-300">
                    {dest.title}
                  </h3>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </section>

      </main>

      {/* Footer */}
      <footer className="w-full text-center py-8 text-sm text-slate-500 border-t border-white/5 glass mt-24">
        <p>© 2026 Tripsy Trip Planner & Expense Manager. All rights reserved.</p>
      </footer>
    </div>
  );
}
