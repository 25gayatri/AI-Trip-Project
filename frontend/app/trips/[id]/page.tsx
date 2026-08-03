'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { 
  Compass, Calendar, MapPin, Users, IndianRupee, Sparkles, Map as MapIcon, 
  CloudSun, CreditCard, RefreshCw, Send, ArrowLeft, Plus, Trash2, 
  Loader2, AlertCircle, Info, AlertTriangle, Navigation, CheckCircle, X
} from 'lucide-react';
import { api } from '../../../services/api';
import { 
  Trip, Member, Expense, SettlementData, BudgetDashboardData, 
  Place, AttractionsGrouped, WeatherData, ItineraryDay, ChatMessage,
  Attraction 
} from '../../../types';
import BudgetCharts from '../../../components/BudgetCharts';
import ExpenseForm from '../../../components/ExpenseForm';
import { useWeather } from '../../../hooks/useWeather';
import { motion, AnimatePresence } from 'framer-motion';
import ImageWithFallback from '../../../components/ImageWithFallback';
import WeatherCard from '../../../components/WeatherCard';
import WeatherForecast from '../../../components/WeatherForecast';
import ReceiptScanner from '../../../components/ReceiptScanner';
import VoiceExpense from '../../../components/VoiceExpense';
import SettlementCard from '../../../components/SettlementCard';
import BudgetTracker from '../../../components/BudgetTracker';
import ExpenseDashboard from '../../../components/ExpenseDashboard';

// Load Leaflet map dynamically with SSR disabled to prevent SSR window reference errors
const MapComponent = dynamic(() => import('../../../components/Map'), { 
  ssr: false,
  loading: () => (
    <div className="w-full h-[450px] bg-slate-900/60 rounded-2xl flex items-center justify-center border border-white/5 shimmer">
      <p className="text-slate-400">Loading interactive map engine...</p>
    </div>
  )
});

type TabType = 'itinerary' | 'explore' | 'map' | 'weather' | 'expenses' | 'settlements';

export default function TripWorkspacePage() {
  const params = useParams();
  const router = useRouter();
  const tripId = params.id as string;

  const [activeTab, setActiveTab] = useState<TabType>('itinerary');
  const [trip, setTrip] = useState<Trip | null>(null);
  const [coverUrl, setCoverUrl] = useState<string>('');
  const [gallery, setGallery] = useState<string[]>([]);
  const [activeImgIndex, setActiveImgIndex] = useState<number>(0);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Tab 1: Itinerary state
  const [itinerary, setItinerary] = useState<ItineraryDay[]>([]);
  const [loadingItinerary, setLoadingItinerary] = useState(false);
  const [itineraryError, setItineraryError] = useState('');

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Refs for tracking active timers and requests
  const itineraryTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const itineraryAbortControllerRef = React.useRef<AbortController | null>(null);
  const toastTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToast({ message, type });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Tab 2: Explore state (Attractions & Hotels)
  const [hotels, setHotels] = useState<Place[]>([]);
  const [restaurants, setRestaurants] = useState<Place[]>([]);
  const [services, setServices] = useState<{ hospitals: Place[]; atms: Place[]; petrol_pumps: Place[] }>({ hospitals: [], atms: [], petrol_pumps: [] });
  const [attractions, setAttractions] = useState<AttractionsGrouped>({});
  const [exploreCategory, setExploreCategory] = useState<'hotels' | 'restaurants' | 'attractions' | 'services'>('attractions');
  const [attractionFilter, setAttractionFilter] = useState<string>('All');
  const [loadingExplore, setLoadingExplore] = useState(false);
  const [visibleAttractionsCount, setVisibleAttractionsCount] = useState(6);
  const [visibleHotelsCount, setVisibleHotelsCount] = useState(6);
  const [visibleRestaurantsCount, setVisibleRestaurantsCount] = useState(6);

  // Reset pagination counters when category or filter changes
  useEffect(() => {
    setVisibleAttractionsCount(6);
  }, [attractionFilter]);

  useEffect(() => {
    setVisibleAttractionsCount(6);
    setVisibleHotelsCount(6);
    setVisibleRestaurantsCount(6);
  }, [exploreCategory]);

  // Tab 3: Route Map state
  const [route, setRoute] = useState<any>(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

  // Tab 4: Weather hook integration
  const { weather: openWeather, loading: loadingOpenWeather, error: openWeatherError } = useWeather(trip?.destination || '', tripId);

  // Tab 5 & 6: Expense & Settlement state
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budgetDashboard, setBudgetDashboard] = useState<BudgetDashboardData | null>(null);
  const [settlements, setSettlements] = useState<SettlementData | null>(null);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  
  // Members Management states
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberPhone, setNewMemberPhone] = useState('');
  const [memberActionLoading, setMemberActionLoading] = useState(false);
  
  // Expense sub-tabs: 'dashboard' | 'ledger' | 'scanner' | 'voice'
  const [expenseSubTab, setExpenseSubTab] = useState<'dashboard' | 'ledger' | 'scanner' | 'voice'>('dashboard');
  const [ocrInitialValues, setOcrInitialValues] = useState<any>(undefined);

  // Helper to refresh settlements and dashboard data
  const refreshExpenseData = async () => {
    try {
      const budgetData = await api.getBudgetDashboard(tripId);
      setBudgetDashboard(budgetData);
    } catch (e: any) {
      console.error("Failed to refresh budget dashboard:", e);
      showToast("Failed to refresh budget details.", 'error');
    }

    try {
      const expensesData = await api.getExpenses(tripId);
      setExpenses(expensesData);
    } catch (e: any) {
      console.error("Failed to refresh expenses:", e);
      showToast("Failed to refresh expenses.", 'error');
    }

    try {
      const settlementsData = await api.getSettlements(tripId);
      setSettlements(settlementsData);
    } catch (e: any) {
      console.error("Failed to refresh settlements:", e);
      showToast("Failed to refresh smart settlements.", 'error');
    }
  };

  const handleSettleDebt = async (fromMemberId: string, toMemberId: string, amount: number) => {
    try {
      const fromMember = members.find(m => m.id === fromMemberId);
      const toMember = members.find(m => m.id === toMemberId);
      if (!fromMember || !toMember) return;

      // Post payment as an expense paid by debtor and shared by creditor
      await api.createExpense(tripId, {
        title: `Settle: ${fromMember.name} ➜ ${toMember.name}`,
        category: 'Other',
        amount: amount,
        date: new Date().toISOString().split('T')[0],
        notes: `Smart settlement payment`,
        payers: [{ member_id: fromMemberId, amount: amount }],
        shares: [{ member_id: toMemberId, amount: amount }]
      });

      await refreshExpenseData();
      showToast("Debt settled successfully!", 'success');
    } catch (err: any) {
      showToast(err.message || "Failed to settle debt.", 'error');
    }
  };

  // Floating Chatbot state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [sendingChat, setSendingChat] = useState(false);

  // Helper to parse potential string-serialized JSON responses from local SQLite cache
  function safeParseArray<T>(data: any): T[] {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error("Failed to parse array data:", e);
      }
    }
    return [];
  }

  function safeParseObject<T>(data: any, fallback: T): T {
    if (!data) return fallback;
    if (typeof data === 'object') return data;
    if (typeof data === 'string') {
      try {
        return JSON.parse(data);
      } catch (e) {
        console.error("Failed to parse object data:", e);
      }
    }
    return fallback;
  }

  const fetchCalled = React.useRef(false);
  const lastTripId = React.useRef<string | null>(null);

  const loadItinerary = async (targetTripId: string, forceFresh = false) => {
    // Clear any existing polling timer
    if (itineraryTimerRef.current) {
      clearTimeout(itineraryTimerRef.current);
      itineraryTimerRef.current = null;
    }

    // Abort previous request if any
    if (itineraryAbortControllerRef.current) {
      itineraryAbortControllerRef.current.abort();
    }
    
    const controller = new AbortController();
    itineraryAbortControllerRef.current = controller;

    setLoadingItinerary(true);
    setItineraryError('');
    try {
      let data: any;
      if (forceFresh) {
        data = await api.regenerateItinerary(targetTripId, controller.signal);
      } else {
        data = await api.getItinerary(targetTripId, controller.signal);
      }

      // Check if data indicates it's generating / processing
      if (data && (data.status === 'generating' || data.status === 'processing')) {
        console.log("[Itinerary] Generation in progress, polling in 5 seconds...");
        setLoadingItinerary(true);
        itineraryTimerRef.current = setTimeout(() => {
          loadItinerary(targetTripId, false);
        }, 5000);
      } else {
        // Successfully loaded itinerary array
        setItinerary(safeParseArray<ItineraryDay>(data));
        setLoadingItinerary(false);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.log("[Itinerary] Fetch aborted.");
        return;
      }
      console.error("[Itinerary] Load failed:", err);
      setLoadingItinerary(false);
      
      const errMsg = err.message || "Failed to load itinerary.";
      setItineraryError(errMsg);
      showToast(errMsg, 'error');
    }
  };

  // Fetch core trip information on mount
  useEffect(() => {
    if (!tripId) return;

    if (lastTripId.current !== tripId) {
      fetchCalled.current = false;
      lastTripId.current = tripId;
    }

    if (fetchCalled.current) return;
    fetchCalled.current = true;

    // Check if token is missing
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('access_token');
      if (!token) {
        router.push('/login?message=Please log in to view this trip.');
        return;
      }
    }

    const controller = new AbortController();

    const fetchCoreTripData = async () => {
      try {
        const { trip: tripData, members: membersData } = await api.getTrip(tripId, controller.signal);
        setTrip(tripData);
        setMembers(membersData);

        // Fetch cover image and gallery dynamically
        api.getTripCoverImage(tripId, controller.signal).then(res => {
          let heroUrl = res.url;
          let galleryList = res.gallery || [];
          
          if (heroUrl.includes('photo-1476514525535') || heroUrl.includes('photo-1507525428034')) {
            heroUrl = `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},travel/all`;
            galleryList = [
              `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},landmark/all`,
              `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},nature/all`,
              `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},beach/all`,
              `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},landscape/all`,
              `https://loremflickr.com/1200/800/${encodeURIComponent(tripData.destination.replace(/\s+/g, ''))},scenery/all`
            ];
          }
          setCoverUrl(heroUrl);
          setGallery([heroUrl, ...galleryList]);
        }).catch(err => {
          if (err.name === 'AbortError') return;
          console.error("Failed to load cover image:", err);
          const fallback = "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=1200&auto=format&fit=crop";
          setCoverUrl(fallback);
          setGallery([fallback]);
        });
        
        try {
          const userData = await api.getMe(controller.signal);
          setCurrentUser(userData);
        } catch (meError: any) {
          if (meError.name !== 'AbortError') {
            console.error("Failed to get current user info:", meError);
          }
        }
        
        // Fetch budget details, settlements, and itinerary immediately
        try {
          const budgetData = await api.getBudgetDashboard(tripId, controller.signal);
          setBudgetDashboard(budgetData);
        } catch (budgetErr: any) {
          if (budgetErr.name !== 'AbortError') {
            console.error("Failed to load budget dashboard:", budgetErr);
            showToast("Failed to load budget details.", 'error');
          }
        }

        try {
          const expensesData = await api.getExpenses(tripId, controller.signal);
          setExpenses(expensesData);
        } catch (expErr: any) {
          if (expErr.name !== 'AbortError') {
            console.error("Failed to load expenses:", expErr);
            showToast("Failed to load expenses.", 'error');
          }
        }

        try {
          const settlementsData = await api.getSettlements(tripId, controller.signal);
          setSettlements(settlementsData);
        } catch (setErr: any) {
          if (setErr.name !== 'AbortError') {
            console.error("Failed to load settlements:", setErr);
            showToast("Failed to load settlements.", 'error');
          }
        }

        setLoading(false);
        
        // Lazy load itinerary
        loadItinerary(tripId, false);
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        if (err.message && (err.message.includes('401') || err.message.toLowerCase().includes('unauthorized'))) {
          // Redirecting to login, do not show Workspace Error
          return;
        }
        console.error("Workspace mount fetch error:", err);
        setError(err.message || "Failed to load trip environment.");
        setLoading(false);
      }
    };

    fetchCoreTripData();

    return () => {
      controller.abort();
      fetchCalled.current = false;
      if (itineraryAbortControllerRef.current) {
        itineraryAbortControllerRef.current.abort();
      }
      if (itineraryTimerRef.current) {
        clearTimeout(itineraryTimerRef.current);
      }
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, [tripId]);

  // Tab change handlers - lazy load data to optimize performance
  const handleTabChange = async (tab: TabType) => {
    setActiveTab(tab);
    if (!tripId || !trip) return;

    if (tab === 'explore' && hotels.length === 0) {
      setLoadingExplore(true);
      try {
        const hotelsData = await api.getHotels(tripId);
        setHotels(safeParseArray<Place>(hotelsData));
        const restaurantsData = await api.getRestaurants(tripId);
        setRestaurants(safeParseArray<Place>(restaurantsData));
        const attractionsData = await api.getAttractions(tripId);
        setAttractions(safeParseObject<AttractionsGrouped>(attractionsData, {}));
        const servicesData = await api.getNearbyServices(tripId);
        setServices(safeParseObject<{ hospitals: Place[]; atms: Place[]; petrol_pumps: Place[] }>(servicesData, { hospitals: [], atms: [], petrol_pumps: [] }));
      } catch (e) {
        console.error("Explore fetch error:", e);
      } finally {
        setLoadingExplore(false);
      }
    }

    if (tab === 'map' && !route) {
      setLoadingRoute(true);
      try {
        if (hotels.length === 0) {
          const hotelsData = await api.getHotels(tripId);
          setHotels(safeParseArray<Place>(hotelsData));
          const restaurantsData = await api.getRestaurants(tripId);
          setRestaurants(safeParseArray<Place>(restaurantsData));
          const attractionsData = await api.getAttractions(tripId);
          setAttractions(safeParseObject<AttractionsGrouped>(attractionsData, {}));
        }
        const routeData = await api.getRoute(tripId);
        setRoute(safeParseObject<any>(routeData, null));
      } catch (e) {
        console.error("Route map error:", e);
      } finally {
        setLoadingRoute(false);
      }
    }
  };

  // Regeneration of Itinerary
  const handleRegenerateItinerary = async () => {
    if (loadingItinerary) return;
    if (!confirm("Regenerate day-wise itinerary? Your current itinerary cache will be overwritten.")) {
      return;
    }
    loadItinerary(tripId, true);
  };

  // Expense creation
  const handleAddExpenseSubmit = async (expenseData: any) => {
    try {
      await api.createExpense(tripId, expenseData);
      
      const expensesData = await api.getExpenses(tripId);
      setExpenses(expensesData);

      const budgetData = await api.getBudgetDashboard(tripId);
      setBudgetDashboard(budgetData);

      const settlementsData = await api.getSettlements(tripId);
      setSettlements(settlementsData);
      
      setShowAddExpense(false);
    } catch (err: any) {
      throw new Error(err.message || "Failed to save expense.");
    }
  };

  // Expense deletion
  const handleDeleteExpense = async (id: string) => {
    if (!confirm("Are you sure you want to delete this expense?")) return;
    try {
      await api.deleteExpense(id);
      
      const expensesData = await api.getExpenses(tripId);
      setExpenses(expensesData);

      const budgetData = await api.getBudgetDashboard(tripId);
      setBudgetDashboard(budgetData);

      const settlementsData = await api.getSettlements(tripId);
      setSettlements(settlementsData);
      showToast("Expense deleted successfully!", 'success');
    } catch (err: any) {
      showToast(err.message || "Failed to delete expense.", 'error');
    }
  };

  // AI Chatbot messages
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMsg = chatInput.trim();
    if (!cleanMsg || sendingChat) return;

    const userMessage: ChatMessage = { role: 'user', content: cleanMsg };
    setChatHistory(prev => [...prev, userMessage]);
    setChatInput('');
    setSendingChat(true);

    try {
      const aiResponse = await api.chatWithAssistant(tripId, cleanMsg, chatHistory);
      const modelMessage: ChatMessage = { role: 'model', content: aiResponse.response };
      setChatHistory(prev => [...prev, modelMessage]);
    } catch (err: any) {
      const errorMessage: ChatMessage = { role: 'model', content: "Error communicating with the assistant: " + (err.message || "Unknown error") };
      setChatHistory(prev => [...prev, errorMessage]);
    } finally {
      setSendingChat(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center">
        <Loader2 className="h-10 w-10 text-blue-500 animate-spin mb-4" />
        <p className="text-slate-400">Synchronizing workspace caches...</p>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center p-6 text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-2xl font-bold mb-2">Workspace Error</h2>
        <p className="text-slate-400 mb-6">{error || "Trip not found."}</p>
        <Link href="/dashboard" className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold transition">
          Return to Dashboard
        </Link>
      </div>
    );
  }

  // Format date range
  const formatRange = (startStr: string, endStr: string) => {
    const s = new Date(startStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const e = new Date(endStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `${s} - ${e}`;
  };

  // Flattened attractions list for filters and mapping
  const allAttractionsList: Attraction[] = [];
  Object.values(attractions).forEach(list => allAttractionsList.push(...list));
  
  const filteredAttractions = attractionFilter === 'All' 
    ? allAttractionsList 
    : allAttractionsList.filter(a => a.category === attractionFilter);

  const getCoverImage = (destination: string, idx: number) => {
    if (coverUrl) return coverUrl;
    const covers = [
      "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop", // Paris
      "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop", // Kyoto
      "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop", // Santorini
      "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop", // Bali
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop", // Beach
      "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?q=80&w=1200&auto=format&fit=crop", // Lake
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop", // Valley
      "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?q=80&w=1200&auto=format&fit=crop"  // Forest
    ];
    const destLower = destination.toLowerCase();
    if (destLower.includes('paris') || destLower.includes('france')) return covers[0];
    if (destLower.includes('kyoto') || destLower.includes('japan') || destLower.includes('tokyo')) return covers[1];
    if (destLower.includes('greece') || destLower.includes('santorini')) return covers[2];
    if (destLower.includes('bali') || destLower.includes('indonesia')) return covers[3];
    if (destLower.includes('beach') || destLower.includes('sea') || destLower.includes('ocean')) return covers[4];
    return covers[idx % covers.length];
  };

  return (
    <div className="min-h-screen flex flex-col max-w-7xl mx-auto w-full px-6 py-4 relative z-10">
      
      {/* Blurred background image to make glass elements pop */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center filter blur-3xl opacity-20 transform scale-110 pointer-events-none"
        style={{ backgroundImage: `url(${getCoverImage(trip.destination, 4)})` }}
      />
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="glow-mesh glow-teal top-[-100px] left-[-100px] opacity-35" />
        <div className="glow-mesh glow-blue bottom-[-100px] right-[-100px] opacity-25" />
      </div>
      
      {/* Dynamic Background elements */}
      <div className="glow-bg top-[-50px] left-[200px]" />

      {/* Redesigned Glassmorphic Header Banner */}
      <section className="relative h-80 rounded-3xl overflow-hidden mb-8 border border-white/10 shadow-2xl z-20 group">
        {/* Cinematic Header Cover Photo Slideshow with Zoom/Fade */}
        <div className="absolute inset-0 z-0">
          <AnimatePresence mode="wait">
            {gallery.length > 0 ? (
              <motion.div
                key={activeImgIndex}
                initial={{ opacity: 0, scale: 1.04 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="absolute inset-0"
              >
                <ImageWithFallback
                  src={gallery[activeImgIndex]}
                  alt={trip.destination}
                  fill
                  priority
                  className="object-cover"
                />
              </motion.div>
            ) : (
              <div 
                className="absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: `url(${getCoverImage(trip.destination, 4)})` }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* Interactive Gallery Thumbnails Carousel at the bottom right */}
        {gallery.length > 1 && (
          <div className="absolute bottom-4 right-4 z-20 flex items-center space-x-2 bg-black/40 backdrop-blur-md border border-white/10 p-1.5 rounded-2xl shadow-xl transition-all duration-300">
            {gallery.slice(0, 6).map((img, i) => (
              <button
                key={i}
                onClick={() => setActiveImgIndex(i)}
                className={`relative w-11 h-11 rounded-xl overflow-hidden border transition-all duration-300 cursor-pointer ${
                  activeImgIndex === i 
                    ? 'border-teal-400 scale-105 shadow-md shadow-teal-500/20' 
                    : 'border-transparent opacity-60 hover:opacity-100 hover:scale-102'
                }`}
              >
                <ImageWithFallback
                  src={img}
                  alt={`Thumbnail ${i + 1}`}
                  fill
                  className="object-cover"
                />
              </button>
            ))}
          </div>
        )}
        {/* Dark overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10 z-10" />

        {/* Back to Dashboard circular button */}
        <Link 
          href="/dashboard" 
          className="absolute top-4 left-4 z-20 flex items-center space-x-2 px-4 py-2 bg-black/40 backdrop-blur-md border border-white/10 hover:border-white/30 text-white rounded-full text-xs font-semibold hover:bg-black/60 transition-all duration-300 shadow-md"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Dashboard</span>
        </Link>

        {/* Ask AI floating button */}
        <button
          onClick={() => setChatOpen(true)}
          className="absolute top-4 right-4 z-20 flex items-center space-x-1.5 px-4 py-2 bg-accent-teal hover:bg-accent-teal-hover border border-white/10 hover:border-white/20 text-white rounded-full text-xs font-bold transition-all duration-300 shadow-lg shadow-accent-teal/20"
        >
          <Sparkles className="h-4 w-4 text-white" />
          <span>Ask AI Assistant</span>
        </button>

        {/* Overlaid Frosted Glass Info panel at the bottom */}
        <div className="absolute bottom-4 inset-x-4 z-20 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl shadow-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-accent-teal text-xs font-bold tracking-wider uppercase mb-1">
              <MapPin className="h-3 w-3" />
              <span>{trip.destination}</span>
              <span className="text-white/40">•</span>
              <span className="text-white/70">From {trip.source}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white font-display">
              {trip.name}
            </h1>
            <div className="flex items-center space-x-3 text-white/70 text-xs mt-2 font-light">
              <div className="flex items-center space-x-1">
                <Calendar className="h-3.5 w-3.5 text-accent-teal" />
                <span>{formatRange(trip.start_date, trip.end_date)}</span>
              </div>
              <span>•</span>
              <div className="flex items-center space-x-2">
                <Users className="h-3.5 w-3.5 text-accent-teal" />
                <span>{members.length} Travelers</span>
                <button
                  onClick={() => setShowMembersModal(true)}
                  className="ml-2 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/5 hover:border-white/15 text-[10px] font-bold transition"
                >
                  Manage Group
                </button>
              </div>
            </div>
          </div>

          <div className="flex gap-6 border-t md:border-t-0 border-white/10 pt-4 md:pt-0">
            <div>
              <span className="text-[9px] text-white/40 uppercase block font-semibold">Budget Pool</span>
              <span className="text-lg font-bold text-white flex items-center">
                <IndianRupee className="h-4.5 w-4.5 text-accent-teal -ml-1" />
                {trip.budget.toLocaleString()} {trip.currency}
              </span>
            </div>
            <div>
              <span className="text-[9px] text-white/40 uppercase block font-semibold">Total Expenses</span>
              <span className={`text-lg font-bold flex items-center ${
                budgetDashboard && budgetDashboard.total_spent > trip.budget ? 'text-red-400' : 'text-accent-teal'
              }`}>
                <IndianRupee className="h-4.5 w-4.5 -ml-1" />
                {budgetDashboard ? budgetDashboard.total_spent.toLocaleString() : '0'} {trip.currency}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs navigation - Glassmorphic segmented controller */}
      <div className="glass p-1.5 rounded-2xl flex space-x-1 overflow-x-auto mb-8 whitespace-nowrap scrollbar-none border border-white/10 z-20">
        {[
          { id: 'itinerary', label: 'AI Itinerary', icon: Sparkles },
          { id: 'explore', label: 'Explore', icon: Compass },
          { id: 'map', label: 'Interactive Map', icon: MapIcon },
          { id: 'weather', label: 'Weather', icon: CloudSun },
          { id: 'expenses', label: 'Expense Manager', icon: CreditCard },
          { id: 'settlements', label: 'Smart Settlements', icon: Users }
        ].map(t => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => handleTabChange(t.id as TabType)}
              className={`flex items-center space-x-2 px-5 py-3 rounded-xl font-bold text-xs md:text-sm transition-all duration-300 ${
                isActive 
                  ? 'bg-white text-black shadow-lg' 
                  : 'text-white/60 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive && t.id === 'itinerary' ? 'animate-pulse text-accent-teal' : ''}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panels */}
      <div className="flex-grow z-10">
        
        {/* Tab 1: Itinerary Timeline */}
        {activeTab === 'itinerary' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold text-white">Daily Itinerary Timeline</h2>
              <button
                onClick={handleRegenerateItinerary}
                disabled={loadingItinerary}
                className="px-4 py-2 border border-slate-700 hover:border-slate-500 hover:bg-slate-800 text-slate-300 font-semibold rounded-xl text-xs transition flex items-center space-x-2"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingItinerary ? 'animate-spin' : ''}`} />
                <span>Regenerate Itinerary</span>
              </button>
            </div>

            {loadingItinerary ? (
              <div className="glass p-12 rounded-3xl border border-white/5 text-center flex flex-col items-center justify-center space-y-4">
                <Loader2 className="h-10 w-10 text-blue-500 animate-spin" />
                <h3 className="text-lg font-bold text-white">Generating Itinerary...</h3>
                <p className="text-slate-400 text-sm max-w-md">Our AI is designing a custom day-by-day plan for your group travel. This will take a few seconds.</p>
                <div className="w-48 bg-slate-800 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-blue-500 h-full rounded-full animate-pulse w-2/3" />
                </div>
              </div>
            ) : itineraryError && itinerary.length === 0 ? (
              <div className="glass p-12 rounded-3xl border border-white/5 text-center flex flex-col items-center justify-center space-y-4">
                <AlertTriangle className="h-12 w-12 text-amber-500 animate-bounce" />
                <h3 className="text-lg font-bold text-white">Could Not Load Itinerary</h3>
                <p className="text-slate-400 text-sm max-w-md">{itineraryError}</p>
                <button
                  onClick={() => loadItinerary(tripId, false)}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Retry Loading</span>
                </button>
              </div>
            ) : itinerary.length === 0 ? (
              <div className="glass p-12 rounded-3xl border border-white/5 text-center flex flex-col items-center justify-center">
                <p className="text-slate-400 italic mb-4">No itinerary generated. Click below to create one with Gemini AI.</p>
                <button
                  onClick={handleRegenerateItinerary}
                  disabled={loadingItinerary}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-800 disabled:text-slate-500 disabled:border-slate-800 text-white font-semibold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg"
                >
                  {loadingItinerary ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>Generate Itinerary</span>
                </button>
              </div>
            ) : (
              <div className="relative border-l-2 border-blue-500/20 ml-4 pl-6 md:pl-8 space-y-12 py-4">
                {itinerary.map(day => (
                  <div key={day.day_number} className="relative">
                    {/* Circle Node */}
                    <div className="absolute top-1.5 -left-[35px] md:-left-[43px] h-6 w-6 rounded-full bg-[#0b0f19] border-2 border-blue-500 flex items-center justify-center font-bold text-blue-500 text-xs shadow-md">
                      {day.day_number}
                    </div>

                    <div className="glass p-6 rounded-3xl border border-white/5">
                      <div className="mb-4">
                        <span className="text-[10px] text-blue-400 uppercase font-extrabold tracking-widest bg-blue-500/10 px-2 py-0.5 rounded">Day {day.day_number}</span>
                        <h3 className="text-lg font-bold text-white mt-1.5">{day.theme}</h3>
                      </div>

                      <div className="space-y-4">
                        {day.activities.map((act, actIdx) => (
                          <div key={actIdx} className="p-4 rounded-2xl bg-slate-900/40 border border-white/5 flex flex-col md:flex-row md:justify-between md:items-start gap-2">
                            <div>
                              <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-400 mb-1">
                                <span>{act.time}</span>
                                {act.location && (
                                  <>
                                    <span>•</span>
                                    <span className="text-slate-400 line-clamp-1">{act.location}</span>
                                  </>
                                )}
                              </div>
                              <h4 className="text-sm font-bold text-slate-200">{act.title}</h4>
                              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{act.description}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Explore Hotels, Restaurants & Attractions */}
        {activeTab === 'explore' && (
          <div className="space-y-6">
            {/* Category Selectors */}
            <div className="flex flex-wrap gap-2.5 border-b border-white/5 pb-4">
              {[
                { id: 'attractions', label: 'Attractions' },
                { id: 'hotels', label: 'Hotels' },
                { id: 'restaurants', label: 'Restaurants' },
                { id: 'services', label: 'Nearby Utilities' }
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setExploreCategory(cat.id as any)}
                  className={`px-4 py-2 text-xs font-bold rounded-xl border transition ${
                    exploreCategory === cat.id
                      ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/15'
                      : 'bg-slate-900/60 border-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Attractions Filter Sub-headers */}
            {exploreCategory === 'attractions' && (
              <div className="flex flex-wrap gap-1.5">
                {['All', 'Beaches', 'Temples', 'Museums', 'Parks', 'Waterfalls', 'Historical Places', 'Adventure', 'Shopping', 'Lakes'].map(cat => (
                  <button
                    key={cat}
                    onClick={() => setAttractionFilter(cat)}
                    className={`px-3 py-1 rounded-full text-[10px] font-semibold transition ${
                      attractionFilter === cat
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-950/50 border border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            {loadingExplore ? (
              <div className="grid md:grid-cols-2 gap-6">
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="glass p-6 rounded-3xl border border-white/5 shimmer h-44" />
                ))}
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-6">
                
                {/* 1. Render Attractions */}
                {exploreCategory === 'attractions' && (
                  filteredAttractions.length === 0 ? (
                    <div className="md:col-span-2 text-center py-12 glass rounded-3xl border border-white/5 italic text-slate-500 text-sm">
                      No cached attractions found for this filter.
                    </div>
                  ) : (
                    <>
                      {filteredAttractions.slice(0, visibleAttractionsCount).map((a, idx) => (
                        <div key={idx} className="glass p-5 rounded-3xl border border-white/5 flex gap-4 group hover:border-white/20 transition-all duration-300">
                          <div className="relative w-24 h-24 rounded-2xl overflow-hidden flex-shrink-0 bg-slate-900">
                            <ImageWithFallback
                              src={a.image || "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=800"}
                              alt={a.name}
                              fill
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </div>
                          <div className="flex flex-col justify-between flex-grow">
                            <div>
                              <span className="text-[9px] font-extrabold uppercase bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded">
                                {a.category}
                              </span>
                              <h3 className="font-bold text-sm md:text-base text-slate-200 mt-1 line-clamp-1">{a.name}</h3>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-3 leading-relaxed">{a.description}</p>
                            </div>
                            <div className="flex items-center justify-between mt-3 text-[10px] text-slate-500 font-medium">
                              <span className="flex items-center space-x-1">
                                <Compass className="h-3 w-3 text-blue-500" />
                                <span>{Math.round(a.distance / 1000)} km away</span>
                              </span>
                              {a.wikipedia && (
                                <a href={a.wikipedia} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">Wiki details</a>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                      {filteredAttractions.length > visibleAttractionsCount && (
                        <div className="md:col-span-2 flex justify-center mt-4">
                          <button
                            onClick={() => setVisibleAttractionsCount(prev => prev + 6)}
                            className="px-5 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-white/10 hover:border-white/20 rounded-xl text-xs font-bold transition-all duration-300 shadow-md shadow-slate-900/40 hover:scale-102 active:scale-98"
                          >
                            Load More Attractions ({filteredAttractions.length - visibleAttractionsCount} remaining)
                          </button>
                        </div>
                      )}
                    </>
                  )
                )}

                {/* 2. Render Hotels */}
                {exploreCategory === 'hotels' && (
                  hotels.length === 0 ? (
                    <div className="md:col-span-2 text-center py-12 glass rounded-3xl border border-white/5 italic text-slate-500 text-sm">
                      No hotels found in destination radius.
                    </div>
                  ) : (
                    <>
                      {hotels.slice(0, visibleHotelsCount).map((h, idx) => (
                        <div key={idx} className="glass p-4 rounded-3xl border border-white/5 flex gap-4 h-40 group hover:border-white/20 transition-all duration-300">
                          {/* Hotel Image with lazy loading, skeleton, and fallback */}
                          <div className="relative w-32 h-full rounded-2xl overflow-hidden flex-shrink-0 bg-slate-900">
                            <ImageWithFallback
                              src={h.image || "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800"}
                              alt={h.name}
                              fill
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </div>
                          <div className="flex flex-col justify-between flex-1 min-w-0">
                            <div>
                              <span className="text-[9px] font-extrabold uppercase bg-blue-500/10 border border-blue-500/20 text-blue-400 px-2 py-0.5 rounded">Hotel Accommodation</span>
                              <h3 className="font-bold text-sm md:text-base text-slate-200 mt-1.5 line-clamp-1 group-hover:text-teal-400 transition-colors">{h.name}</h3>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">{h.address}</p>
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium flex items-center space-x-1.5 border-t border-white/5 pt-2.5 mt-2">
                              <Compass className="h-3.5 w-3.5 text-blue-500" />
                              <span>{h.distance ? `${Math.round(h.distance / 1000)} km away from center` : 'Proximity Bias'}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                      {hotels.length > visibleHotelsCount && (
                        <div className="md:col-span-2 flex justify-center mt-4">
                          <button
                            onClick={() => setVisibleHotelsCount(prev => prev + 6)}
                            className="px-5 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-white/10 hover:border-white/20 rounded-xl text-xs font-bold transition-all duration-300 shadow-md shadow-slate-900/40 hover:scale-102 active:scale-98"
                          >
                            Load More Hotels ({hotels.length - visibleHotelsCount} remaining)
                          </button>
                        </div>
                      )}
                    </>
                  )
                )}

                {/* 3. Render Restaurants */}
                {exploreCategory === 'restaurants' && (
                  restaurants.length === 0 ? (
                    <div className="md:col-span-2 text-center py-12 glass rounded-3xl border border-white/5 italic text-slate-500 text-sm">
                      No dining options loaded in destination radius.
                    </div>
                  ) : (
                    <>
                      {restaurants.slice(0, visibleRestaurantsCount).map((r, idx) => (
                        <div key={idx} className="glass p-5 rounded-3xl border border-white/5 flex gap-4 h-40 group hover:border-white/20 transition-all duration-300">
                          {/* Restaurant Image with fallback */}
                          <div className="relative w-32 h-full rounded-2xl overflow-hidden flex-shrink-0 bg-slate-900">
                            <ImageWithFallback
                              src={r.image || "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=800"}
                              alt={r.name}
                              fill
                              className="object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </div>
                          <div className="flex flex-col justify-between flex-1 min-w-0">
                            <div>
                              <span className="text-[9px] font-extrabold uppercase bg-rose-500/10 border border-rose-500/20 text-rose-400 px-2 py-0.5 rounded">Catering & Restaurant</span>
                              <h3 className="font-bold text-sm md:text-base text-slate-200 mt-1.5 line-clamp-1 group-hover:text-teal-400 transition-colors">{r.name}</h3>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">{r.address}</p>
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium flex items-center space-x-1.5 border-t border-white/5 pt-2.5 mt-2">
                              <Compass className="h-3.5 w-3.5 text-rose-500" />
                              <span>{r.distance ? `${Math.round(r.distance / 1000)} km away` : 'Proximity Bias'}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                      {restaurants.length > visibleRestaurantsCount && (
                        <div className="md:col-span-2 flex justify-center mt-4">
                          <button
                            onClick={() => setVisibleRestaurantsCount(prev => prev + 6)}
                            className="px-5 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-white/10 hover:border-white/20 rounded-xl text-xs font-bold transition-all duration-300 shadow-md shadow-slate-900/40 hover:scale-102 active:scale-98"
                          >
                            Load More Restaurants ({restaurants.length - visibleRestaurantsCount} remaining)
                          </button>
                        </div>
                      )}
                    </>
                  )
                )}

                {/* 4. Render Nearby Services */}
                {exploreCategory === 'services' && (
                  <div className="md:col-span-2 space-y-8">
                    {/* Hospitals */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center space-x-1.5">
                        <AlertTriangle className="h-4.5 w-4.5 text-red-500" />
                        <span>Nearby Hospitals & Medical Facilities</span>
                      </h4>
                      <div className="grid md:grid-cols-2 gap-4">
                        {services.hospitals.length === 0 ? <p className="text-xs text-slate-500 italic">None found within radius.</p> :
                          services.hospitals.map((h, i) => (
                            <div key={i} className="bg-slate-900/40 p-4 rounded-2xl border border-white/5 text-xs">
                              <h5 className="font-bold text-slate-200 line-clamp-1">{h.name}</h5>
                              <p className="text-slate-400 mt-1 line-clamp-2">{h.address}</p>
                            </div>
                          ))
                        }
                      </div>
                    </div>

                    {/* ATMs */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center space-x-1.5">
                        <IndianRupee className="h-4.5 w-4.5 text-blue-500" />
                        <span>ATMs & Financial Terminals</span>
                      </h4>
                      <div className="grid md:grid-cols-2 gap-4">
                        {services.atms.length === 0 ? <p className="text-xs text-slate-500 italic">None found within radius.</p> :
                          services.atms.map((h, i) => (
                            <div key={i} className="bg-slate-900/40 p-4 rounded-2xl border border-white/5 text-xs">
                              <h5 className="font-bold text-slate-200 line-clamp-1">{h.name}</h5>
                              <p className="text-slate-400 mt-1 line-clamp-2">{h.address}</p>
                            </div>
                          ))
                        }
                      </div>
                    </div>

                    {/* Petrol Pumps */}
                    <div>
                      <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center space-x-1.5">
                        <Navigation className="h-4.5 w-4.5 text-emerald-500" />
                        <span>Petrol & Fuel Stations</span>
                      </h4>
                      <div className="grid md:grid-cols-2 gap-4">
                        {services.petrol_pumps.length === 0 ? <p className="text-xs text-slate-500 italic">None found within radius.</p> :
                          services.petrol_pumps.map((h, i) => (
                            <div key={i} className="bg-slate-900/40 p-4 rounded-2xl border border-white/5 text-xs">
                              <h5 className="font-bold text-slate-200 line-clamp-1">{h.name}</h5>
                              <p className="text-slate-400 mt-1 line-clamp-2">{h.address}</p>
                            </div>
                          ))
                        }
                      </div>
                    </div>

                  </div>
                )}

              </div>
            )}
          </div>
        )}

        {/* Tab 3: Interactive Map */}
        {activeTab === 'map' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center flex-wrap gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Interactive Route & Points Map</h2>
                {route && (
                  <p className="text-xs text-slate-400 mt-1">
                    Route between locations: <strong className="text-blue-400">{route.distance_km} km</strong> estimated <strong className="text-emerald-400">{route.duration_hours} hrs</strong> drive time.
                  </p>
                )}
              </div>
            </div>

            {loadingRoute ? (
              <div className="w-full h-[450px] bg-slate-900/60 rounded-3xl flex items-center justify-center border border-white/5 shimmer">
                <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
              </div>
            ) : (
              <div className="h-[480px] w-full rounded-3xl overflow-hidden shadow-2xl relative border border-white/5">
                {trip.destination_lat && trip.destination_lon && (
                  <MapComponent
                    lat={trip.destination_lat}
                    lon={trip.destination_lon}
                    hotels={hotels}
                    restaurants={restaurants}
                    attractions={allAttractionsList}
                    routeGeometry={route?.geometry}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Weather Dashboard */}
        {activeTab === 'weather' && (
          <div className="space-y-8">
            <h2 className="text-xl font-bold text-white font-display">Climate & Weather Forecasts</h2>
            
            {loadingOpenWeather ? (
              <div className="space-y-6">
                {/* Weather Skeletons */}
                <div className="glass p-6 rounded-3xl border border-white/10 shimmer h-40" />
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  {[1, 2, 3, 4, 5].map(i => (
                    <div key={i} className="glass p-5 rounded-2xl border border-white/10 shimmer h-48" />
                  ))}
                </div>
              </div>
            ) : openWeatherError || !openWeather ? (
              <div className="glass p-12 rounded-3xl border border-white/10 text-center">
                <p className="text-white/60 italic">Weather information is currently unavailable.</p>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Current Weather Card */}
                <WeatherCard weather={openWeather.current} />

                {/* 5-day Forecast Cards */}
                <WeatherForecast forecast={openWeather.forecast} />
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Expense Manager */}
        {activeTab === 'expenses' && (
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Expense Workspace</h2>
                <p className="text-xs text-slate-400 mt-1">Multi-payer splits, receipts OCR, voice logging, and analytical charts.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'ledger', label: 'Ledger Table' },
                  { id: 'scanner', label: 'OCR Scanner' },
                  { id: 'voice', label: 'Voice Entry' }
                ].map(sub => (
                  <button
                    key={sub.id}
                    onClick={() => {
                      setExpenseSubTab(sub.id as any);
                      setError('');
                    }}
                    className={`px-4 py-2 text-xs font-bold rounded-xl border transition ${
                      expenseSubTab === sub.id
                        ? 'bg-blue-600 border-blue-500 text-white shadow-md'
                        : 'bg-slate-900/60 border-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setOcrInitialValues(undefined);
                    setShowAddExpense(true);
                  }}
                  className="px-4 py-2 bg-accent-teal hover:bg-accent-teal-hover border border-white/5 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Manual Entry</span>
                </button>
              </div>
            </div>

            {/* Modal for adding expense */}
            {showAddExpense && (
              <div className="fixed inset-0 z-55 flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-md">
                <div className="w-full max-w-2xl glass p-8 rounded-3xl border border-white/10 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
                  <h2 className="text-xl font-extrabold text-white mb-6 border-b border-white/5 pb-3">Record Group Expense</h2>
                  <ExpenseForm
                    tripId={tripId}
                    members={members}
                    currency={trip.currency}
                    initialValues={ocrInitialValues}
                    onSubmit={async (data) => {
                      await handleAddExpenseSubmit(data);
                      setOcrInitialValues(undefined);
                    }}
                    onCancel={() => {
                      setShowAddExpense(false);
                      setOcrInitialValues(undefined);
                    }}
                  />
                </div>
              </div>
            )}

            {/* Modal for managing trip members */}
            {showMembersModal && (
              <div className="fixed inset-0 z-55 flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-md text-white">
                <div className="w-full max-w-xl glass p-8 rounded-3xl border border-white/10 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200 space-y-6">
                  <div className="flex items-center justify-between border-b border-white/5 pb-3">
                    <h2 className="text-xl font-extrabold text-white flex items-center space-x-2">
                      <Users className="h-5 w-5 text-accent-teal" />
                      <span>Manage Group Members</span>
                    </h2>
                    <button
                      onClick={() => {
                        setShowMembersModal(false);
                        setNewMemberName('');
                        setNewMemberEmail('');
                        setNewMemberPhone('');
                      }}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* List of current members */}
                  <div className="space-y-4 max-h-[35vh] overflow-y-auto pr-2">
                    {members.map(m => {
                      const isOwner = m.role === 'owner';
                      
                      return (
                        <div key={m.id} className="p-3.5 rounded-2xl bg-slate-900/40 border border-white/5 flex items-center justify-between gap-4">
                          <div className="flex items-center space-x-3">
                            <div className="h-8 w-8 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center font-bold text-xs">
                              {m.name.substring(0,2).toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="text-sm font-bold text-white">{m.name}</span>
                                {isOwner && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[8px] uppercase font-semibold">
                                    Owner
                                  </span>
                                )}
                                {!isOwner && m.role === 'member' && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-400 text-[8px] uppercase font-semibold">
                                    Member
                                  </span>
                                )}
                                {m.role === 'guest' && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-500/10 border border-slate-500/20 text-slate-400 text-[8px] uppercase font-semibold">
                                    Guest
                                  </span>
                                )}
                                {m.status === 'pending' && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[8px] uppercase font-semibold animate-pulse">
                                    Pending Approval
                                  </span>
                                )}
                              </div>
                              {m.email && <span className="text-[10px] text-slate-400 block mt-0.5">{m.email}</span>}
                            </div>
                          </div>

                          <div className="flex items-center space-x-2">
                            {/* Approve button if pending and user is owner */}
                            {currentUser?.id === trip.created_by && m.status === 'pending' && (
                              <button
                                onClick={async () => {
                                  try {
                                    setMemberActionLoading(true);
                                    await api.approveJoinRequest(tripId, m.id);
                                    const { members: updated } = await api.getTrip(tripId);
                                    setMembers(updated);
                                    showToast("Member approved successfully!", 'success');
                                  } catch (err: any) {
                                    showToast(err.message || "Failed to approve member.", 'error');
                                  } finally {
                                    setMemberActionLoading(false);
                                  }
                                }}
                                disabled={memberActionLoading}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] rounded-lg transition disabled:opacity-50"
                              >
                                Approve
                              </button>
                            )}

                            {/* Remove button if user is owner and member is not owner */}
                            {currentUser?.id === trip.created_by && !isOwner && (
                              <button
                                onClick={async () => {
                                  if (!confirm(`Are you sure you want to remove ${m.name} from the trip?`)) return;
                                  try {
                                    setMemberActionLoading(true);
                                    await api.removeTripMember(tripId, m.id);
                                    const { members: updated } = await api.getTrip(tripId);
                                    setMembers(updated);
                                    await refreshExpenseData();
                                    showToast("Member removed successfully!", 'success');
                                  } catch (err: any) {
                                    showToast(err.message || "Failed to remove member.", 'error');
                                  } finally {
                                    setMemberActionLoading(false);
                                  }
                                }}
                                disabled={memberActionLoading}
                                className="p-1.5 hover:bg-red-500/10 text-slate-400 hover:text-red-400 rounded-lg transition disabled:opacity-50"
                                title="Remove traveler"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Add Member form for owner */}
                  {currentUser?.id === trip.created_by && (
                    <form 
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newMemberName.trim()) return;
                        try {
                          setMemberActionLoading(true);
                          await api.addTripMember(tripId, {
                            name: newMemberName,
                            email: newMemberEmail.trim() || undefined,
                            phone: newMemberPhone.trim() || undefined
                          });
                          setNewMemberName('');
                          setNewMemberEmail('');
                          setNewMemberPhone('');
                          const { members: updated } = await api.getTrip(tripId);
                          setMembers(updated);
                          await refreshExpenseData();
                          showToast("Member added successfully!", 'success');
                        } catch (err: any) {
                          showToast(err.message || "Failed to add member.", 'error');
                        } finally {
                          setMemberActionLoading(false);
                        }
                      }}
                      className="space-y-3 border-t border-white/5 pt-4"
                    >
                      <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Add or Invite Member</h3>
                      
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        <input
                          type="text"
                          required
                          placeholder="Name (e.g. Akash)"
                          value={newMemberName}
                          onChange={(e) => setNewMemberName(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-accent-teal"
                        />
                        <input
                          type="email"
                          placeholder="Email (optional)"
                          value={newMemberEmail}
                          onChange={(e) => setNewMemberEmail(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-accent-teal"
                        />
                        <input
                          type="text"
                          placeholder="Phone (optional)"
                          value={newMemberPhone}
                          onChange={(e) => setNewMemberPhone(e.target.value)}
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-accent-teal"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={memberActionLoading || !newMemberName.trim()}
                        className="w-full py-2 bg-accent-teal hover:bg-accent-teal-hover text-slate-950 font-bold rounded-xl text-xs transition disabled:opacity-50 flex items-center justify-center space-x-1"
                      >
                        {memberActionLoading ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Adding Member...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            <span>Add Member</span>
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {/* Render selected subtab */}
            {expenseSubTab === 'dashboard' && budgetDashboard && (
              <div className="space-y-8">
                <ExpenseDashboard
                  budgetDashboard={budgetDashboard}
                  settlements={settlements}
                  expenses={expenses}
                  members={members}
                  currency={trip.currency}
                />
                <div className="grid md:grid-cols-2 gap-8">
                  <BudgetTracker
                    budgetDashboard={budgetDashboard}
                    currency={trip.currency}
                  />
                  <div className="glass p-6 rounded-3xl border border-white/5 space-y-4">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Quick Split Guide</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      This application supports multi-payer bills. You can specify multiple payers who split the bill. 
                      You can also split bills by custom amounts, percentages, or select a single traveler.
                    </p>
                    <div className="pt-2 border-t border-white/5 flex gap-2">
                      <button
                        onClick={() => setExpenseSubTab('scanner')}
                        className="px-4 py-2 rounded-xl bg-slate-900 border border-white/5 text-slate-300 hover:text-white text-xs font-semibold transition"
                      >
                        Try OCR Receipt Scanner
                      </button>
                      <button
                        onClick={() => setExpenseSubTab('voice')}
                        className="px-4 py-2 rounded-xl bg-slate-900 border border-white/5 text-slate-300 hover:text-white text-xs font-semibold transition"
                      >
                        Try Voice Entry
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {expenseSubTab === 'scanner' && (
              <div className="glass p-6 rounded-3xl border border-white/5 space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider">OCR Receipt Scanner</h3>
                  <p className="text-xs text-slate-400 mt-1">Upload a receipt image. PaddleOCR will scan and extract all items automatically, then auto-fill the manual entry form.</p>
                </div>
                <ReceiptScanner
                  tripId={tripId}
                  members={members}
                  onExpenseAdded={async () => {
                    try {
                      const expensesData = await api.getExpenses(tripId);
                      setExpenses(expensesData);
                      const budgetData = await api.getBudgetDashboard(tripId);
                      setBudgetDashboard(budgetData);
                      const settlementsData = await api.getSettlements(tripId);
                      setSettlements(settlementsData);
                    } catch (err) {
                      console.error("Failed to refresh ledger after OCR save:", err);
                    }
                  }}
                  onClose={() => setExpenseSubTab('ledger')}
                />
              </div>
            )}

            {expenseSubTab === 'voice' && (
              <div className="glass p-6 rounded-3xl border border-white/5 space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider">Voice Expense Entry</h3>
                  <p className="text-xs text-slate-400 mt-1">Record a spoken sentence like &quot;Rahul paid 850 for seafood dinner.&quot; Whisper will automatically process and create the expense split equally.</p>
                </div>
                <VoiceExpense
                  tripId={tripId}
                  onVoiceSuccess={refreshExpenseData}
                  onClose={() => setExpenseSubTab('dashboard')}
                />
              </div>
            )}

            {expenseSubTab === 'ledger' && (
              <div className="space-y-8">
                {/* Expense History Table */}
                <div className="glass rounded-3xl border border-white/5 overflow-hidden">
                  <div className="p-5 border-b border-white/5">
                    <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider">Transaction History Ledger</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/5 text-slate-400 text-xs font-semibold bg-slate-900/30 uppercase tracking-wider">
                          <th className="p-4">Title</th>
                          <th className="p-4">Category</th>
                          <th className="p-4">Amount</th>
                          <th className="p-4">Date</th>
                          <th className="p-4">Paid By</th>
                          <th className="p-4">Participants</th>
                          <th className="p-4 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expenses.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-12 text-center text-slate-500 italic">
                              No expenses recorded. Add a bill to calculate splits.
                            </td>
                          </tr>
                        ) : (
                          expenses.map(exp => {
                            const paidByStr = exp.payers.map(p => `${p.member_name} (₹${p.amount})`).join(', ');
                            const sharedByStr = exp.shares.map(s => s.member_name).join(', ');
                            return (
                              <tr key={exp.id} className="border-b border-white/5 hover:bg-slate-900/20 transition-colors">
                                <td className="p-4">
                                  <p className="font-bold text-slate-200">{exp.title}</p>
                                  {exp.notes && <p className="text-[11px] text-slate-500 mt-0.5">{exp.notes}</p>}
                                </td>
                                <td className="p-4">
                                  <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 text-xs border border-white/5">
                                    {exp.category}
                                  </span>
                                </td>
                                <td className="p-4 font-bold text-white text-base">
                                  ₹{exp.amount.toLocaleString()}
                                </td>
                                <td className="p-4 text-xs text-slate-400">
                                  {new Date(exp.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                </td>
                                <td className="p-4 text-xs text-slate-400 max-w-[150px] truncate" title={paidByStr}>
                                  {paidByStr}
                                </td>
                                <td className="p-4 text-xs text-slate-400 max-w-[150px] truncate" title={sharedByStr}>
                                  {sharedByStr}
                                </td>
                                <td className="p-4 text-center">
                                  {(currentUser?.id === trip.created_by || exp.created_by === currentUser?.id) ? (
                                    <button
                                      onClick={() => handleDeleteExpense(exp.id)}
                                      className="p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition border border-transparent hover:border-red-500/10"
                                      title="Delete Bill"
                                    >
                                      <Trash2 className="h-4.5 w-4.5" />
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-slate-600 italic">Read-only</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 6: Smart Settlements */}
        {activeTab === 'settlements' && (
          <div className="space-y-8">
            <h2 className="text-xl font-bold text-white">Debt Settlement Optimizations</h2>

            {settlements && (
              <div className="grid md:grid-cols-2 gap-8">
                
                {/* 1. Net Balances Display */}
                <div className="glass p-6 rounded-3xl border border-white/5">
                  <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-4 flex items-center space-x-2">
                    <Info className="h-4.5 w-4.5 text-blue-400" />
                    <span>Member Balances</span>
                  </h3>
                  <div className="space-y-3">
                    {Object.entries(settlements.balances).map(([name, bal]) => {
                      const isOwed = bal > 0.01;
                      const isOwes = bal < -0.01;
                      const isSettled = !isOwed && !isOwes;
                      return (
                        <div key={name} className="flex justify-between items-center p-3 rounded-2xl bg-slate-900/40 border border-white/5">
                          <span className="text-sm font-semibold text-slate-200">{name}</span>
                          <span className={`text-sm font-bold ${
                            isOwed ? 'text-emerald-400' : isOwes ? 'text-red-400' : 'text-slate-400'
                          }`}>
                            {isSettled ? 'Settled Up' : `${isOwed ? 'Gets back' : 'Owes'} ₹${Math.abs(bal).toLocaleString()}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Enhanced Optimized Settlements Card */}
                <SettlementCard
                  settlements={settlements}
                  currency={trip.currency}
                  onSettleDebt={handleSettleDebt}
                />

              </div>
            )}
          </div>
        )}

      </div>

      {/* FLOATING AI ASSISTANT DRAWER PANEL */}
      {chatOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[480px] bg-slate-950/95 border-l border-white/10 shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300 backdrop-blur-md">
          {/* Header */}
          <div className="p-4 border-b border-white/5 flex justify-between items-center bg-slate-900/50">
            <div className="flex items-center space-x-2">
              <Sparkles className="h-5 w-5 text-emerald-400 animate-pulse" />
              <div>
                <h3 className="font-bold text-white text-sm">AI Travel Assistant</h3>
                <p className="text-[10px] text-slate-400">Context: {trip.destination}</p>
              </div>
            </div>
            <button
              onClick={() => setChatOpen(false)}
              className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Messages list */}
          <div className="flex-grow p-4 overflow-y-auto space-y-4">
            {chatHistory.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-center p-6 text-slate-400 italic">
                <Compass className="h-12 w-12 text-blue-500/40 mb-3 animate-spin-slow" />
                <p className="text-sm">Ask me anything about your trip to {trip.destination}!</p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-[280px]">Need local attractions, weather checklists, budget optimization, or general tips?</p>
              </div>
            )}
            
            {chatHistory.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div key={idx} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div className={`p-3.5 rounded-2xl max-w-[85%] text-xs leading-relaxed border ${
                    isUser 
                      ? 'bg-blue-600 border-blue-500 text-white rounded-br-none' 
                      : 'bg-slate-900 border-white/5 text-slate-200 rounded-bl-none shadow-lg'
                  }`}>
                    {msg.content}
                  </div>
                </div>
              );
            })}
            
            {sendingChat && (
              <div className="flex justify-start">
                <div className="p-3.5 rounded-2xl bg-slate-900 border border-white/5 text-slate-400 text-xs flex items-center space-x-2 rounded-bl-none shadow-lg shimmer">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                  <span>AI is mapping details...</span>
                </div>
              </div>
            )}
          </div>

          {/* Message input */}
          <form onSubmit={handleSendChat} className="p-4 border-t border-white/5 bg-slate-900/50 flex space-x-2">
            <input
              type="text"
              placeholder="Ask about hotels, packing, weather tips..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition text-xs"
            />
            <button
              type="submit"
              disabled={sendingChat || !chatInput.trim()}
              className="p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-500 shadow-md shadow-blue-600/10 transition disabled:opacity-50 flex-shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-[9999] flex items-center gap-3 px-5 py-4 rounded-2xl border backdrop-blur-md shadow-lg transition-all duration-300 ${
          toast.type === 'error' 
            ? 'bg-rose-950/90 border-rose-500/30 text-rose-200 shadow-rose-950/20' 
            : toast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/30 text-emerald-200 shadow-emerald-950/20'
              : 'bg-slate-900/90 border-blue-500/30 text-blue-200 shadow-slate-950/20'
        }`}>
          <div className="text-xs font-bold">{toast.message}</div>
          <button onClick={() => setToast(null)} className="text-xs opacity-50 hover:opacity-100 font-bold ml-2">✕</button>
        </div>
      )}
    </div>
  );
}
