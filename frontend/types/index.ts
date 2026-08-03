export interface User {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
}

export interface Member {
  id: string;
  trip_id: string;
  name: string;
  email?: string;
  user_id?: string;
  phone?: string;
  is_registered?: boolean;
  role?: string;
  status?: string;
  joined_at?: string;
  created_at: string;
}

export interface Trip {
  id: string;
  name: string;
  source: string;
  destination: string;
  destination_lat?: number;
  destination_lon?: number;
  start_date: string;
  end_date: string;
  budget: number;
  currency: string;
  number_of_travelers: number;
  description?: string;
  created_by: string;
  created_at: string;
}

export interface PayerInput {
  member_id: string;
  amount: number;
}

export interface ShareInput {
  member_id: string;
  amount: number;
}

export interface ExpensePayer {
  member_id: string;
  member_name: string;
  amount: number;
}

export interface ExpenseShare {
  member_id: string;
  member_name: string;
  amount: number;
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  notes?: string;
  created_by?: string;
  created_at: string;
  payers: ExpensePayer[];
  shares: ExpenseShare[];
  receipt_image?: string;
}

export interface SettlementTransaction {
  from_member_id: string;
  from_member_name: string;
  to_member_id: string;
  to_member_name: string;
  amount: number;
}

export interface SettlementData {
  balances: { [memberName: string]: number };
  transactions: SettlementTransaction[];
}

export interface CategorySpend {
  category: string;
  amount: number;
}

export interface DailySpend {
  date: string;
  amount: number;
}

export interface BudgetDashboardData {
  budget: number;
  total_spent: number;
  remaining_budget: number;
  category_spending: CategorySpend[];
  daily_spending: DailySpend[];
}

export interface Place {
  name: string;
  category: string;
  lat: number;
  lon: number;
  address?: string;
  distance?: number;
  place_id?: string;
  image?: string;
}

export interface Attraction {
  name: string;
  xid: string;
  category: string;
  lat: number;
  lon: number;
  distance: number;
  image?: string;
  description: string;
  rating: number;
  wikipedia?: string;
}

export interface AttractionsGrouped {
  [category: string]: Attraction[];
}

export interface WeatherDay {
  date: string;
  day: string;
  short_date: string;
  temp: number;
  humidity: number;
  wind_speed: number;
  rain_probability: number;
  description: string;
  icon: string;
}

export interface WeatherData {
  current: {
    temp: number;
    feels_like: number;
    humidity: number;
    wind_speed: number;
    rain: number;
    description: string;
    icon: string;
  };
  forecast: WeatherDay[];
}

export interface Activity {
  time: string;
  title: string;
  description: string;
  location: string;
}

export interface ItineraryDay {
  day_number: number;
  theme: string;
  activities: Activity[];
}

export interface ChatMessage {
  role: 'user' | 'model';
  content: string;
}
