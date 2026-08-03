'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Compass, MapPin, Calendar, IndianRupee, Users, Plus, X, 
  ArrowLeft, ArrowRight, Loader2, FileText, Globe 
} from 'lucide-react';
import { api } from '../../../services/api';

export default function NewTripPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form states
  const [name, setName] = useState('');
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [travelers, setTravelers] = useState(1);
  const [description, setDescription] = useState('');
  
  // Friend members list state
  const [currentFriend, setCurrentFriend] = useState('');
  const [friends, setFriends] = useState<string[]>([]);

  const handleAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = currentFriend.trim();
    if (!cleanName) return;

    if (friends.includes(cleanName)) {
      setError('Member name already added');
      return;
    }

    setFriends([...friends, cleanName]);
    setCurrentFriend('');
    setError('');
  };

  const handleRemoveFriend = (index: number) => {
    setFriends(friends.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    // Validations
    if (!name || !source || !destination || !startDate || !endDate || !budget) {
      setError('Please fill in all required fields marked with *');
      return;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (end < start) {
      setError('End date cannot be earlier than start date');
      return;
    }

    const budgetVal = parseFloat(budget);
    if (isNaN(budgetVal) || budgetVal <= 0) {
      setError('Budget must be a positive number');
      return;
    }

    setLoading(true);

    try {
      await api.createTrip({
        name,
        source,
        destination,
        start_date: startDate,
        end_date: endDate,
        budget: budgetVal,
        currency,
        number_of_travelers: travelers,
        description,
        members: friends
      });
      router.push('/dashboard');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to create trip. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen p-6 flex flex-col items-center justify-center bg-[#0b0f19] text-[#f8fafc]">
      
      {/* Blurred background image to make glass elements pop */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center filter blur-3xl opacity-15 transform scale-110 pointer-events-none"
        style={{ backgroundImage: `url('https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?q=80&w=2021&auto=format&fit=crop')` }}
      />

      {/* Decorative Orbs */}
      <div className="glow-bg top-[-50px] left-[-50px]" />

      <div className="w-full max-w-3xl glass p-8 md:p-10 rounded-3xl border border-white/10 shadow-2xl relative z-10 my-8">
        {/* Navigation */}
        <Link href="/dashboard" className="inline-flex items-center space-x-2 text-white/60 hover:text-white transition mb-6 text-sm font-semibold">
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Dashboard</span>
        </Link>

        {/* Header */}
        <div className="flex items-center space-x-3 mb-8">
          <div className="h-12 w-12 rounded-full bg-white/10 backdrop-blur flex items-center justify-center text-accent-teal border border-white/10">
            <Compass className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white font-display">Create New Trip</h1>
            <p className="text-white/60 text-sm font-light">Configure your destination details and seed travel friends.</p>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center space-x-2">
            <X className="h-5 w-5 flex-shrink-0 cursor-pointer" onClick={() => setError('')} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Section 1: Core Trip Settings */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="md:col-span-2">
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Trip Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Summer Vacation, Weekend Getaway"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
              />
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Source Location *
              </label>
              <div className="relative">
                <MapPin className="absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
                <input
                  type="text"
                  placeholder="e.g. New Delhi, India"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Destination City *
              </label>
              <div className="relative">
                <MapPin className="absolute left-4 top-3.5 h-5 w-5 text-accent-teal" />
                <input
                  type="text"
                  placeholder="e.g. Goa, Paris"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Start Date *
              </label>
              <div className="relative">
                <Calendar className="absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                End Date *
              </label>
              <div className="relative">
                <Calendar className="absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Total Budget *
              </label>
              <div className="relative">
                <IndianRupee className="absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
                <input
                  type="number"
                  placeholder="50000"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Currency & Travelers
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div className="relative">
                  <Globe className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full pl-9 pr-2 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white focus:outline-none focus:border-accent-teal transition text-sm appearance-none"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
                <div className="relative">
                  <Users className="absolute left-3 top-3.5 h-4 w-4 text-slate-500" />
                  <input
                    type="number"
                    min="1"
                    value={travelers}
                    onChange={(e) => setTravelers(parseInt(e.target.value) || 1)}
                    className="w-full pl-9 pr-2 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white focus:outline-none focus:border-accent-teal transition text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-300 text-xs font-semibold uppercase tracking-wider mb-2">
                Description / Notes
              </label>
              <div className="relative">
                <FileText className="absolute left-4 top-3.5 h-5 w-5 text-slate-500" />
                <textarea
                  placeholder="Add details, packing notes, flights info, etc."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition resize-none"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Manage Group Friends */}
          <div className="border-t border-white/10 pt-6">
            <h3 className="text-sm font-bold text-slate-200 uppercase tracking-wider mb-3">Group Members</h3>
            <p className="text-white/60 text-xs mb-4">Add members who will participate and share expenses. The creator is added automatically.</p>
            
            <div className="flex space-x-3 mb-4">
              <input
                type="text"
                placeholder="Enter member's name (e.g. Alice)"
                value={currentFriend}
                onChange={(e) => setCurrentFriend(e.target.value)}
                className="flex-grow px-4 py-3 rounded-xl bg-slate-900/60 border border-white/10 text-white placeholder-slate-500 focus:outline-none focus:border-accent-teal transition text-sm"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFriend(e);
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddFriend}
                className="px-5 py-3 bg-accent-teal/10 border border-accent-teal/20 text-accent-teal rounded-xl hover:bg-accent-teal/25 transition text-sm font-semibold flex items-center space-x-2"
              >
                <Plus className="h-4 w-4" />
                <span>Add Member</span>
              </button>
            </div>

            {/* Friends list badges */}
            <div className="flex flex-wrap gap-2.5">
              {friends.length === 0 && (
                <span className="text-xs text-white/40 italic">No additional friends added. Single traveler trip.</span>
              )}
              {friends.map((friend, idx) => (
                <div key={idx} className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-xs text-slate-200">
                  <span>{friend}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFriend(idx)}
                    className="p-0.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Form Actions */}
          <div className="border-t border-white/10 pt-6 flex justify-end space-x-4">
            <Link
              href="/dashboard"
              className="px-6 py-3.5 rounded-full border border-white/20 text-white font-semibold bg-white/10 hover:bg-white/20 text-sm transition"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="px-8 py-3.5 bg-white text-black font-semibold rounded-full hover:bg-slate-200 transition disabled:opacity-50 flex items-center space-x-2 text-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Geocoding destination...</span>
                </>
              ) : (
                <>
                  <span>Create Trip Space</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
