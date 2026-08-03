'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Compass, Mail, Lock, AlertCircle, ArrowRight, Loader2, 
  Eye, EyeOff, Sparkles, Info, X
} from 'lucide-react';
import { api } from '../../services/api';
import AnimatedTravelBackground from '../../components/AnimatedTravelBackground';

const slides = [
  {
    image: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?q=80&w=1200&auto=format&fit=crop',
    title: 'Plan Smarter. Travel Better.',
    description: 'AI-Powered Trip Planning'
  },
  {
    image: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?q=80&w=1200&auto=format&fit=crop',
    title: 'Create Itineraries in Seconds',
    description: 'Personalized day-wise schedules'
  },
  {
    image: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop',
    title: 'Track Group Expenses',
    description: 'Split bills with friends seamlessly'
  },
  {
    image: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop',
    title: 'Explore Hidden Gems',
    description: 'Uncover places off the beaten path'
  },
  {
    image: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?q=80&w=1200&auto=format&fit=crop',
    title: 'Luxury Meets AI',
    description: 'Automate your travel logistics'
  },
  {
    image: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop',
    title: 'Journey Confidently',
    description: 'Weather alerts & offline recommendations'
  }
];

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);
  
  // Custom Modal state for features that are not yet in backend (Social OAuth / Forgot password)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState('');
  const [modalContent, setModalContent] = useState('');

  const router = useRouter();

  // Handle slideshow auto-play
  useEffect(() => {
    const slideTimer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(slideTimer);
  }, []);

  // Handle Remember Me email load
  useEffect(() => {
    const savedEmail = localStorage.getItem('tripsy_remember_email');
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (!email || !password) {
        throw new Error('Please fill in all fields');
      }

      await api.login(email, password);

      // Handle remember me storage
      if (rememberMe) {
        localStorage.setItem('tripsy_remember_email', email);
      } else {
        localStorage.removeItem('tripsy_remember_email');
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleMockAction = (featureName: string) => {
    setModalTitle(featureName);
    setModalContent(`The ${featureName} integration is coming soon to Tripsy AI. We are currently using direct secure email-password authentication.`);
    setModalOpen(true);
  };

  return (
    <div className="relative min-h-screen flex flex-col md:flex-row bg-[#0b0f19] text-[#f8fafc] overflow-hidden select-none font-sans">
      
      {/* Immersive Background */}
      <AnimatedTravelBackground />

      {/* LEFT PANEL: Form with Glassmorphism Card */}
      <div className="relative flex-1 flex items-center justify-center p-6 sm:p-10 md:p-12 lg:p-16 z-10 order-2 md:order-1 md:w-[60%] lg:w-[50%]">
        
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="w-full max-w-md relative"
        >
          {/* Card Border Glow */}
          <motion.div
            animate={{ opacity: [0.15, 0.35, 0.15] }}
            transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -inset-1 bg-gradient-to-r from-teal-500 via-blue-500 to-indigo-500 rounded-[26px] blur-md z-0 pointer-events-none"
          />

          <div className="relative z-10 bg-slate-950/50 backdrop-blur-2xl p-8 md:p-10 rounded-3xl border border-white/10 shadow-2xl">
            
            {/* Logo */}
            <div className="flex flex-col items-center mb-8">
              <Link href="/" className="flex items-center space-x-2.5 text-2xl font-extrabold tracking-tight text-white mb-2">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 25, repeat: Infinity, ease: "linear" }}
                  className="bg-white/10 p-2 rounded-full border border-white/10"
                >
                  <Compass className="h-7 w-7 text-teal-400" />
                </motion.div>
                <span className="bg-gradient-to-r from-teal-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent">
                  Tripsy AI
                </span>
              </Link>
              <p className="text-slate-400 text-sm text-center">Welcome back! Plan your next adventure.</p>
            </div>

            {error && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center space-x-2.5"
              >
                <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-400" />
                <span>{error}</span>
              </motion.div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Email */}
              <div className="space-y-2">
                <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider pl-1" htmlFor="email">
                  Email Address
                </label>
                <div className="relative group">
                  <Mail className="absolute left-4 top-3.5 h-5 w-5 text-slate-500 group-focus-within:text-teal-400 transition-colors" />
                  <input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 transition-all duration-300"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-2">
                <div className="flex justify-between items-center px-1">
                  <label className="text-slate-300 text-xs font-semibold uppercase tracking-wider" htmlFor="password">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => handleMockAction('Forgot Password')}
                    className="text-xs text-teal-400 hover:text-teal-300 transition-colors hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative group">
                  <Lock className="absolute left-4 top-3.5 h-5 w-5 text-slate-500 group-focus-within:text-teal-400 transition-colors" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-12 pr-12 py-3.5 rounded-xl bg-slate-900/60 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10 transition-all duration-300"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-3.5 text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center px-1">
                <label className="flex items-center space-x-2.5 cursor-pointer text-slate-300 hover:text-white transition-colors">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-white/10 bg-slate-900 text-teal-500 focus:ring-0 focus:ring-offset-0 h-4.5 w-4.5 transition"
                  />
                  <span className="text-sm">Remember me</span>
                </label>
              </div>

              {/* Sign In Button */}
              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="w-full py-4 bg-gradient-to-r from-teal-500 via-teal-600 to-blue-600 text-white font-semibold rounded-xl hover:from-teal-600 hover:to-blue-700 shadow-lg shadow-teal-500/15 hover:shadow-teal-500/25 transition disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin text-white" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="h-5 w-5" />
                  </>
                )}
              </motion.button>
            </form>

            <div className="mt-8 text-center text-sm text-slate-400">
              Don't have an account?{" "}
              <Link href="/register" className="text-teal-400 hover:text-teal-300 hover:underline font-semibold">
                Register Here
              </Link>
            </div>

          </div>
        </motion.div>
      </div>

      {/* RIGHT PANEL: Automatic Slideshow */}
      <div className="relative w-full md:w-[40%] lg:w-[50%] h-[35vh] md:h-auto overflow-hidden order-1 md:order-2">
        {/* Slides */}
        {slides.map((slide, index) => (
          <motion.div
            key={index}
            initial={{ opacity: 0 }}
            animate={{ opacity: index === currentSlide ? 1 : 0 }}
            transition={{ duration: 1.2 }}
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${slide.image})` }}
          />
        ))}

        {/* Dark Vignette Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-black/60 z-10" />

        {/* Text Overlay synced with the Slideshow */}
        <div className="absolute inset-0 z-20 flex flex-col justify-end p-8 md:p-14 lg:p-20">
          <div className="max-w-md">
            
            {/* Animated travel icon */}
            <motion.div 
              key={`badge-${currentSlide}`}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-teal-500/20 backdrop-blur-md border border-teal-500/30 text-xs text-teal-300 font-semibold mb-4"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-300 animate-pulse" />
              <span>Smart Travel Platform</span>
            </motion.div>

            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide}
                initial={{ opacity: 0, y: 25 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -25 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="space-y-3"
              >
                <h2 className="text-3xl lg:text-5xl font-black text-white leading-tight uppercase font-display tracking-tight">
                  {slides[currentSlide].title}
                </h2>
                <p className="text-slate-300 text-base lg:text-lg font-light leading-relaxed">
                  {slides[currentSlide].description}
                </p>
              </motion.div>
            </AnimatePresence>

            {/* Slide Indicators */}
            <div className="flex space-x-2 mt-8">
              {slides.map((_, index) => (
                <button
                  key={index}
                  onClick={() => setCurrentSlide(index)}
                  className={`h-2 rounded-full transition-all duration-500 ${
                    index === currentSlide ? 'w-8 bg-teal-400' : 'w-2 bg-white/30'
                  }`}
                  aria-label={`Go to slide ${index + 1}`}
                />
              ))}
            </div>

          </div>
        </div>
      </div>

      {/* Feature Notification Modal */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            {/* Modal Card */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative bg-slate-900 border border-white/10 w-full max-w-sm p-6 rounded-2xl shadow-2xl z-10 flex flex-col items-center text-center"
            >
              <button
                onClick={() => setModalOpen(false)}
                className="absolute top-4 right-4 text-slate-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
              
              <div className="bg-teal-500/10 p-3 rounded-full border border-teal-500/20 text-teal-400 mb-4">
                <Info className="w-6 h-6" />
              </div>
              
              <h3 className="text-lg font-bold text-white mb-2">{modalTitle}</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                {modalContent}
              </p>
              
              <button
                onClick={() => setModalOpen(false)}
                className="w-full py-2.5 bg-teal-500 hover:bg-teal-600 text-black font-semibold rounded-xl transition"
              >
                Got it
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
