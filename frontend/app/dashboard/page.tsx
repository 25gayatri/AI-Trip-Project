'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Compass, Calendar, MapPin, Users, Plus, LogOut, 
  Trash2, ArrowRight, Loader2, Sun, Moon, Info, Sparkles, Navigation,
  AlertCircle, ChevronLeft, ChevronRight
} from 'lucide-react';
import { api } from '../../services/api';
import { Trip, User } from '../../types';
import AnimatedTravelBackground from '../../components/AnimatedTravelBackground';
import ImageWithFallback from '../../components/ImageWithFallback';

export default function DashboardPage() {
  const [user, setUser] = useState<User | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isLight, setIsLight] = useState(false);
  
  // Slide state matching the Kerala UI layout
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [coverImages, setCoverImages] = useState<Record<string, string>>({});
  const [imagesLoaded, setImagesLoaded] = useState<Record<string, boolean>>({});
  const [bgLoaded, setBgLoaded] = useState(false);

  const router = useRouter();
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIsLight(document.documentElement.classList.contains('light-theme'));
    
    const fetchDashboardData = async () => {
      try {
        const currentUser = await api.getMe();
        setUser(currentUser);
        
        const userTrips = await api.getTrips();
        setTrips(userTrips);

        if (userTrips.length > 0) {
          // Default active trip is the first current or upcoming trip, or fallback to the first trip
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const active = userTrips.find(t => new Date(t.start_date) <= today && today <= new Date(t.end_date)) || userTrips[0];
          setActiveTrip(active);

          // Fetch cover images for all trips concurrently
          userTrips.forEach(async (trip, idx) => {
            try {
              const res = await api.getTripCoverImage(trip.id);
              let imgUrl = res?.url;
              if (!imgUrl) {
                imgUrl = getCoverImageFallback(trip.destination, idx);
              } else if (imgUrl.includes('photo-1476514525535') || imgUrl.includes('photo-1507525428034')) {
                imgUrl = `https://loremflickr.com/1200/800/${encodeURIComponent(trip.destination.replace(/\s+/g, ''))},travel/all`;
              }
              setCoverImages(prev => ({ ...prev, [trip.id]: imgUrl }));
            } catch (err) {
              setCoverImages(prev => ({ ...prev, [trip.id]: getCoverImageFallback(trip.destination, idx) }));
            }
          });
        }
      } catch (err: any) {
        console.error("Dashboard error:", err);
        setError("Failed to fetch dashboard data. Please log in again.");
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const handleLogout = () => {
    api.logout();
  };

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

  const handleDeleteTrip = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this trip? All expenses and itinerary caches will be permanently deleted.')) {
      return;
    }

    try {
      await api.deleteTrip(id);
      const updatedTrips = trips.filter(t => t.id !== id);
      setTrips(updatedTrips);
      
      if (activeTrip?.id === id) {
        setActiveTrip(updatedTrips.length > 0 ? updatedTrips[0] : null);
      }
    } catch (err: any) {
      alert(err.message || "Failed to delete trip");
    }
  };

  const calculateDays = (start: string, end: string) => {
    const diffTime = Math.abs(new Date(end).getTime() - new Date(start).getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return `${diffDays} ${diffDays === 1 ? 'Day' : 'Days'}`;
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
  };

  const isEmpty = trips.length === 0;
  const currentActiveTrip = isEmpty ? null : activeTrip;
  const displayTrips = trips;
  
  const activeImage = currentActiveTrip ? (coverImages[currentActiveTrip.id] || 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200') : 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200';

  if (loading) {
    return (
      <div className="relative min-h-screen flex flex-col justify-center items-center bg-[#0b0f19] text-[#f8fafc] overflow-hidden">
        <AnimatedTravelBackground />
        <div className="relative z-10 flex flex-col items-center">
          <Loader2 className="h-12 w-12 text-teal-400 animate-spin mb-4" />
          <p className="text-slate-400 font-light tracking-wide animate-pulse">Loading your premium dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="relative min-h-screen flex flex-col justify-center items-center p-6 text-center bg-[#0b0f19] text-[#f8fafc] overflow-hidden">
        <AnimatedTravelBackground />
        <div className="relative z-10 bg-slate-950/40 backdrop-blur-xl border border-white/10 p-8 rounded-3xl max-w-md shadow-2xl">
          <AlertCircle className="h-14 w-14 text-red-500 mx-auto mb-4 animate-bounce" />
          <h2 className="text-2xl font-bold mb-2">Authentication Failed</h2>
          <p className="text-slate-400 mb-6 font-light">{error}</p>
          <Link href="/login" className="inline-flex px-8 py-3.5 bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white rounded-full font-semibold transition-all duration-300 shadow-lg shadow-teal-500/20 hover:scale-105">
            Log In Again
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#050811] text-[#f8fafc] overflow-hidden font-sans select-none justify-between">
      
      {/* Dynamic Background slideshow with image cross-fade transition */}
      <div className="absolute inset-0 z-0">
        <AnimatePresence mode="popLayout">
          {activeImage && (
            <motion.div
              key={currentActiveTrip?.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8 }}
              className="absolute inset-0 z-0 scale-100 hover:scale-[1.03] transition-transform duration-[12s] ease-out pointer-events-none"
            >
              <ImageWithFallback
                src={activeImage}
                alt={currentActiveTrip?.destination || "Travel Destination"}
                fill
                priority
                className="object-cover"
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dark Vignette Overlay exactly like the Kerala Tourism reference image */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/50 to-black/70 z-10" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-transparent to-black/40 z-10" />
      </div>

      {/* Top Header */}
      <header className="relative z-30 max-w-7xl mx-auto w-full px-6 py-6 flex justify-between items-center bg-transparent">
        <div className="flex items-center space-x-2.5">
          <Link href="/" className="flex items-center space-x-2.5">
            <div className="bg-white/10 p-1.5 rounded-full border border-white/10 text-teal-400">
              <Compass className="h-5.5 w-5.5" />
            </div>
            <span className="font-extrabold bg-gradient-to-r from-teal-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent text-xl tracking-tight">
              Tripsy AI
            </span>
          </Link>
        </div>
        <div className="flex items-center space-x-4">
          <button
            onClick={toggleTheme}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-teal-400 transition border border-white/10 cursor-pointer"
            aria-label="Toggle Theme"
          >
            {isLight ? <Moon className="h-5 w-5 text-white" /> : <Sun className="h-5 w-5 text-white" />}
          </button>
          <div className="hidden md:block text-right">
            <p className="text-sm font-bold text-white leading-tight">{user?.full_name}</p>
            <p className="text-xs text-white/40 font-light">{user?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-red-500/10 border border-white/10 hover:border-red-500/25 text-white hover:text-red-400 transition duration-300 flex items-center space-x-2 cursor-pointer"
            title="Log Out"
          >
            <LogOut className="h-5 w-5" />
            <span className="text-sm font-semibold hidden md:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* Main Split Layout Content */}
      <main className="relative z-20 max-w-7xl mx-auto w-full px-6 py-6 flex-grow flex flex-col lg:flex-row justify-center lg:items-center gap-12">
        
        {/* LEFT COLUMN: Destination Branding & Search/Planning Bar */}
        <div className="flex-1 flex flex-col justify-center space-y-6 lg:max-w-2xl">
          {isEmpty ? (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="space-y-4"
            >
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-teal-500/10 backdrop-blur-md border border-teal-500/20 text-xs text-teal-300 font-semibold uppercase tracking-wider">
                <Sparkles className="h-3.5 w-3.5 text-teal-400 animate-pulse" />
                <span>Welcome back, {user?.full_name?.split(' ')[0] || "Traveler"}</span>
              </div>
              <h1 className="text-4xl sm:text-6xl font-black text-white uppercase tracking-tight font-display leading-tight">
                No trips yet. Create your first adventure.
              </h1>
              <p className="text-slate-300 font-light text-base leading-relaxed max-w-lg">
                Start planning your next dream vacation. Generate AI-powered day-wise itineraries, explore nearby attractions, research destination weather, and track expenses together with your group.
              </p>
            </motion.div>
          ) : (
            <AnimatePresence mode="wait">
              {currentActiveTrip && (
                <motion.div
                  key={currentActiveTrip.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="space-y-4"
                >
                  <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-teal-500/10 backdrop-blur-md border border-teal-500/20 text-xs text-teal-300 font-semibold uppercase tracking-wider">
                    <Sparkles className="h-3.5 w-3.5 text-teal-400 animate-pulse" />
                    <span>Welcome back, {user?.full_name?.split(' ')[0] || "Traveler"}</span>
                  </div>

                  <div className="space-y-1">
                    <h1 className="text-5xl sm:text-7xl lg:text-8xl font-black text-white uppercase tracking-tight font-display leading-none break-all">
                      {currentActiveTrip.destination}
                    </h1>
                    <p className="text-teal-400 text-sm font-bold tracking-widest uppercase flex items-center space-x-1.5 pl-1">
                      <Navigation className="h-4 w-4 rotate-45" />
                      <span>{currentActiveTrip.name}</span>
                    </p>
                  </div>

                  <p className="text-slate-300 font-light text-base leading-relaxed pl-1 max-w-lg">
                    {currentActiveTrip.description || 
                      `Explore the gorgeous landscapes, cultural wonders, and local highlights of ${currentActiveTrip.destination}. Schedule daily itineraries and manage your joint budgets seamlessly.`
                    }
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          )}

          {/* Search / Planning Pill Bar (exactly like the reference image) */}
          {!isEmpty && currentActiveTrip && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="bg-white/10 backdrop-blur-xl border border-white/10 rounded-full pl-6 pr-3.5 py-3.5 flex items-center justify-between w-full max-w-xl shadow-2xl"
            >
              <div className="flex-1 border-r border-white/10 pr-4 min-w-0">
                <span className="text-[9px] uppercase tracking-widest text-teal-400 font-bold block">Destination</span>
                <span className="text-sm font-semibold text-white truncate block">{currentActiveTrip.destination}</span>
              </div>
              <div className="flex-1 border-r border-white/10 px-4 min-w-0">
                <span className="text-[9px] uppercase tracking-widest text-teal-400 font-bold block">Duration</span>
                <span className="text-sm font-semibold text-white truncate block">{calculateDays(currentActiveTrip.start_date, currentActiveTrip.end_date)}</span>
              </div>
              <div className="flex-1 px-4 min-w-0">
                <span className="text-[9px] uppercase tracking-widest text-teal-400 font-bold block">Budget Pool</span>
                <span className="text-sm font-bold text-white truncate block">
                  {currentActiveTrip.budget.toLocaleString()} {currentActiveTrip.currency}
                </span>
              </div>
              
              {/* Route Action Button */}
              <Link
                href={`/trips/${currentActiveTrip.id}`}
                className="bg-emerald-600 hover:bg-emerald-500 hover:scale-105 active:scale-95 transition-all p-3 rounded-full text-white shadow-lg flex items-center justify-center cursor-pointer"
                title="Open Trip Space"
              >
                <ArrowRight className="h-5 w-5" />
              </Link>
            </motion.div>
          )}

          {/* Plan Trip CTA inside left section */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.4 }}
            className="flex items-center space-x-4 pl-1"
          >
            <Link
              href="/trips/new"
              className="px-6 py-3 bg-white hover:bg-slate-200 text-black font-bold text-xs rounded-full transition shadow-lg hover:scale-105"
            >
              Plan Your Adventure
            </Link>
            {currentActiveTrip && !isEmpty && user?.id === currentActiveTrip.created_by && (
              <button
                onClick={(e) => handleDeleteTrip(currentActiveTrip.id, e)}
                className="flex items-center space-x-1.5 text-xs text-red-400/80 hover:text-red-400 transition"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete Active Trip</span>
              </button>
            )}
          </motion.div>
        </div>

        {/* RIGHT COLUMN: Interactive Slider of Destination Cards */}
        {!isEmpty && (
          <div className="flex-1 w-full lg:w-auto relative flex flex-col justify-center space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-widest text-white/50">
                Your Journeys ({displayTrips.length})
              </span>
              <div className="flex space-x-2">
                <button 
                  onClick={() => {
                    if (carouselRef.current) carouselRef.current.scrollBy({ left: -260, behavior: 'smooth' });
                  }}
                  className="p-1.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-white cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button 
                  onClick={() => {
                    if (carouselRef.current) carouselRef.current.scrollBy({ left: 260, behavior: 'smooth' });
                  }}
                  className="p-1.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-white cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Cards Carousel */}
            <div 
              ref={carouselRef}
              className="flex space-x-6 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-none pb-6 pt-2 w-full"
            >
              {displayTrips.map((trip, idx) => {
                const isActive = currentActiveTrip?.id === trip.id;
                const cardImage = coverImages[trip.id] || 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800';

                return (
                  <div key={trip.id} className="snap-start flex-shrink-0 flex flex-col space-y-2 select-none">
                    {/* Destination label above card */}
                    <span className={`text-[10px] font-bold tracking-widest uppercase pl-1 transition-colors duration-300 ${
                      isActive ? 'text-teal-400' : 'text-white/40'
                    }`}>
                      {trip.destination}
                    </span>
                    
                    {/* Card with Entrance & Zoom Animations */}
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.5, delay: idx * 0.05, ease: "easeOut" }}
                      whileHover={{ y: -6 }}
                      onClick={() => {
                        setBgLoaded(false);
                        setActiveTrip(trip);
                      }}
                      className={`relative w-44 h-56 sm:w-52 sm:h-64 rounded-2xl overflow-hidden cursor-pointer shadow-2xl border transition-all duration-300 group ${
                        isActive ? 'border-teal-400 shadow-teal-500/20' : 'border-white/10 hover:border-white/30'
                      }`}
                    >
                      {/* Background image zooms slightly on hover (scale 1.05) */}
                      <div className="absolute inset-0 transition-transform duration-700 ease-out group-hover:scale-105 z-0">
                        <ImageWithFallback
                          src={cardImage}
                          alt={trip.name}
                          fill
                          className="object-cover"
                        />
                      </div>

                      {/* Dark gradient overlay for readability (Hero-style overlay) */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent z-10 transition-opacity duration-300 group-hover:via-black/45" />

                      {/* Details overlay inside card */}
                      <div className="absolute bottom-3 inset-x-3 z-20">
                        <p className="text-white font-bold text-xs sm:text-sm truncate leading-tight">{trip.name}</p>
                        <p className="text-[9px] text-white/50 font-light flex items-center space-x-1.5 mt-1 leading-none">
                          <Calendar className="h-3 w-3 text-teal-400" />
                          <span>{formatDate(trip.start_date)}</span>
                        </p>
                      </div>

                      {/* Overlay Action */}
                      <div className="absolute top-3 left-3 z-20">
                        {isActive && (
                          <span className="bg-teal-400/20 border border-teal-400/40 text-teal-300 text-[8px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-md">
                            Selected
                          </span>
                        )}
                      </div>
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </main>



      {/* Footer */}
      <footer className="relative z-30 py-4 text-center text-[10px] text-slate-600 bg-black/40 backdrop-blur-md border-t border-white/5">
        <p>© 2026 Tripsy Trip Planner & Expense Manager. All rights reserved.</p>
      </footer>
    </div>
  );
}

/* =================================================
IMAGE CATALOG / COVER IMAGE FALLBACKS
================================================= */
const getCoverImageFallback = (destination: string, idx: number) => {
  const covers = [
    "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=800&auto=format&fit=crop", // Paris
    "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=800&auto=format&fit=crop", // Bali
    "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=800&auto=format&fit=crop", // Santorini
    "https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=800&auto=format&fit=crop", // Switzerland
    "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=800&auto=format&fit=crop", // Goa
    "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=800&auto=format&fit=crop", // Kerala
    "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=800&auto=format&fit=crop", // Dubai
    "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?q=80&w=800&auto=format&fit=crop"  // Default lake
  ];
  const destLower = destination.toLowerCase();
  if (destLower.includes('paris') || destLower.includes('france')) return covers[0];
  if (destLower.includes('bali') || destLower.includes('indonesia')) return covers[1];
  if (destLower.includes('greece') || destLower.includes('santorini')) return covers[2];
  if (destLower.includes('swiss') || destLower.includes('alps') || destLower.includes('switzerland')) return covers[3];
  if (destLower.includes('goa')) return covers[4];
  if (destLower.includes('kerala') || destLower.includes('kochi') || destLower.includes('munnar')) return covers[5];
  if (destLower.includes('dubai') || destLower.includes('emirates')) return covers[6];
  return covers[idx % covers.length];
};
