import { 
  User, Member, Trip, Expense, SettlementData, 
  BudgetDashboardData, Place, AttractionsGrouped, 
  WeatherData, ItineraryDay, ChatMessage 
} from '../types';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

class ApiService {
  private activeRequests: Record<string, Promise<any>> = {};

  private getHeaders(): HeadersInit {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };
    
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('access_token');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
    
    return headers;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}, attempt = 1): Promise<T> {
    const method = options.method || 'GET';
    let bodyKey = '';
    if (options.body) {
      if (options.body instanceof FormData) {
        bodyKey = Math.random().toString();
      } else {
        bodyKey = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      }
    }
    const key = `${method}:${endpoint}:${bodyKey}`;

    if (key in this.activeRequests) {
      console.log(`[ApiService] Deduplicating concurrent request for: ${method} ${endpoint}`);
      return this.activeRequests[key] as Promise<T>;
    }

    const makeRequest = async (): Promise<T> => {
      const url = `${API_BASE_URL}${endpoint}`;
      const headers = {
        ...this.getHeaders(),
        ...options.headers,
      };

      if (options.body instanceof FormData) {
        delete (headers as any)['Content-Type'];
      }

      try {
        const response = await fetch(url, { ...options, headers });

        if (response.status === 401) {
          if (typeof window !== 'undefined') {
            localStorage.removeItem('access_token');
            if (window.location.pathname !== '/' && window.location.pathname !== '/login' && window.location.pathname !== '/register') {
              window.location.href = '/login?message=Session expired. Please log in.';
            }
          }
          throw new Error('401 Unauthorized');
        }

        if (!response.ok) {
          let errorBody = '';
          try {
            const json = await response.json();
            errorBody = typeof json.detail === 'object' ? JSON.stringify(json.detail) : (json.detail || JSON.stringify(json));
          } catch {
            try {
              errorBody = await response.text();
            } catch {
              errorBody = 'No response body';
            }
          }

          console.error(`[ApiService] Request failed details:
- URL: ${url}
- Method: ${method}
- HTTP Status: ${response.status}
- Response Body: ${errorBody}
- Exception Message: None (HTTP Status ${response.status} Error)
- Stack Trace: ${new Error().stack}`);

          throw new Error(`API Error: ${method} ${url} returned status ${response.status}. Detail: ${errorBody}`);
        }

        if (response.status === 204) {
          return {} as T;
        }

        return response.json();

      } catch (err: any) {
        if (err.name === 'AbortError') {
          throw err;
        }
        if (err.message === '401 Unauthorized') {
          throw err;
        }

        const isNetworkError = err instanceof TypeError || err.message.includes('Failed to fetch') || err.message.toLowerCase().includes('network');
        
        if (isNetworkError) {
          console.warn(`[ApiService] Network error on attempt ${attempt} for ${method} ${url}:`, err);
          
          if (attempt === 1) {
            console.log(`[ApiService] Retrying request ${method} ${url} (Attempt 2)...`);
            // We need to clean activeRequests[key] before retrying so the retry doesn't hit the cached promise
            delete this.activeRequests[key];
            const retryPromise = this.request<T>(endpoint, options, 2);
            this.activeRequests[key] = retryPromise;
            return retryPromise;
          }

          console.error(`[ApiService] Connection failed end-to-end:
- URL: ${url}
- Method: ${method}
- HTTP Status: Network Error (0)
- Response Body: None (Failed to Fetch)
- Exception Message: ${err.message}
- Stack Trace: ${err.stack}`);
          
          throw new Error("Cannot connect to backend server. Please make sure the FastAPI server is running.");
        }

        throw err;
      } finally {
        delete this.activeRequests[key];
      }
    };

    const promise = makeRequest();
    this.activeRequests[key] = promise;
    return promise;
  }

  // Authentication
  async register(email: string, password_hash: string, full_name: string): Promise<User> {
    return this.request<User>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password: password_hash, full_name }),
    });
  }

  async login(email: string, password_hash: string): Promise<{ access_token: string; token_type: string; user: User }> {
    const data = await this.request<{ access_token: string; token_type: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: password_hash }),
    });
    
    if (typeof window !== 'undefined') {
      localStorage.setItem('access_token', data.access_token);
    }
    
    return data;
  }

  logout(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('access_token');
      window.location.href = '/';
    }
  }

  async getMe(signal?: AbortSignal): Promise<User> {
    return this.request<User>('/api/auth/me', { signal });
  }

  // Trips
  async getTrips(): Promise<Trip[]> {
    return this.request<Trip[]>('/api/trips');
  }

  async getTrip(id: string, signal?: AbortSignal): Promise<{ trip: Trip; members: any[] }> {
    return this.request<{ trip: Trip; members: any[] }>(`/api/trips/${id}`, { signal });
  }

  async createTrip(tripData: {
    name: string;
    source: string;
    destination: string;
    start_date: string;
    end_date: string;
    budget: number;
    currency: string;
    number_of_travelers: number;
    description: string;
    members: string[];
  }): Promise<Trip> {
    return this.request<Trip>('/api/trips', {
      method: 'POST',
      body: JSON.stringify(tripData),
    });
  }

  async deleteTrip(id: string): Promise<void> {
    return this.request<void>(`/api/trips/${id}`, {
      method: 'DELETE',
    });
  }

  async getTripCoverImage(tripId: string, signal?: AbortSignal): Promise<{ url: string; gallery?: string[] }> {
    return this.request<{ url: string; gallery?: string[] }>(`/api/trips/${tripId}/cover-image`, { signal });
  }

  // Trip Caches (Geoapify, OpenTripMap, Weather, Itinerary)
  async getHotels(tripId: string): Promise<Place[]> {
    return this.request<Place[]>(`/api/trips/${tripId}/hotels`);
  }

  async getRestaurants(tripId: string): Promise<Place[]> {
    return this.request<Place[]>(`/api/trips/${tripId}/restaurants`);
  }

  async getNearbyServices(tripId: string): Promise<{ hospitals: Place[]; atms: Place[]; petrol_pumps: Place[] }> {
    return this.request<{ hospitals: Place[]; atms: Place[]; petrol_pumps: Place[] }>(`/api/trips/${tripId}/nearby-services`);
  }

  async getRoute(tripId: string): Promise<any> {
    return this.request<any>(`/api/trips/${tripId}/route`);
  }

  async getAttractions(tripId: string): Promise<AttractionsGrouped> {
    return this.request<AttractionsGrouped>(`/api/trips/${tripId}/attractions`);
  }

  async getWeather(tripId: string, signal?: AbortSignal): Promise<WeatherData> {
    return this.request<WeatherData>(`/api/trips/${tripId}/weather`, { signal });
  }

  async getItinerary(tripId: string, signal?: AbortSignal): Promise<ItineraryDay[]> {
    return this.request<ItineraryDay[]>(`/api/trips/${tripId}/itinerary`, { signal });
  }

  async regenerateItinerary(tripId: string, signal?: AbortSignal): Promise<ItineraryDay[]> {
    return this.request<ItineraryDay[]>(`/api/trips/${tripId}/itinerary/regenerate`, {
      method: 'POST',
      signal
    });
  }

  // Expenses
  async getExpenses(tripId: string, signal?: AbortSignal): Promise<Expense[]> {
    return this.request<Expense[]>(`/api/trips/${tripId}/expenses`, { signal });
  }

  async createExpense(tripId: string, expenseData: {
    title: string;
    category: string;
    amount: number;
    date: string;
    notes?: string;
    payers: { member_id: string; amount: number }[];
    shares: { member_id: string; amount: number }[];
  }): Promise<Expense> {
    return this.request<Expense>(`/api/trips/${tripId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(expenseData),
    });
  }

  async deleteExpense(expenseId: string): Promise<void> {
    return this.request<void>(`/api/expenses/${expenseId}`, {
      method: 'DELETE',
    });
  }

  async getBudgetDashboard(tripId: string, signal?: AbortSignal): Promise<BudgetDashboardData> {
    return this.request<BudgetDashboardData>(`/api/trips/${tripId}/budget-dashboard`, { signal });
  }

  async getSettlements(tripId: string, signal?: AbortSignal): Promise<SettlementData> {
    return this.request<SettlementData>(`/api/trips/${tripId}/settlements`, { signal });
  }

  async getSettlementsExplanation(tripId: string): Promise<{ explanation: string }> {
    return this.request<{ explanation: string }>(`/api/trips/${tripId}/settlements/explain`);
  }

  // AI Assistant Chat
  async chatWithAssistant(tripId: string, message: string, history: ChatMessage[]): Promise<{ response: string }> {
    return this.request<{ response: string }>(`/api/trips/${tripId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    });
  }

  // Scans a receipt file
  async scanReceipt(tripId: string, file: File, voiceTranscript?: string): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    if (voiceTranscript) {
      formData.append('voice_transcript', voiceTranscript);
    }
    
    const headers = { ...this.getHeaders() } as any;
    delete headers['Content-Type'];

    return this.request<any>(`/api/trips/${tripId}/expenses/scan-receipt`, {
      method: 'POST',
      headers,
      body: formData
    });
  }

  // Uploads spoken voice recording and returns the text transcript
  async uploadVoiceRecording(tripId: string, audioBlob: Blob): Promise<{ transcript: string }> {
    console.log("[ApiService] uploadVoiceRecording called:", { tripId, blobSize: audioBlob.size, blobType: audioBlob.type });
    const formData = new FormData();
    formData.append('file', audioBlob, 'recording.webm');
    formData.append('trip_id', tripId);

    console.log("[ApiService] FormData entries to send:");
    formData.forEach((value, key) => {
      if (value instanceof Blob) {
        console.log(` - ${key}: Blob of size ${value.size} bytes, type=${value.type}`);
      } else {
        console.log(` - ${key}: ${value}`);
      }
    });

    const headers = { ...this.getHeaders() } as any;
    delete headers['Content-Type'];

    return this.request<{ transcript: string }>('/api/voice-expense', {
      method: 'POST',
      headers,
      body: formData
    });
  }

  // Sends the transcript text to be parsed and saved as an expense (optionally with resolve mappings and pre-parsed/edited data)
  async processVoiceTranscript(tripId: string, transcript: string, resolveMappings?: Record<string, any>, parsedData?: any): Promise<any> {
    return this.request<any>('/api/voice-expense/process', {
      method: 'POST',
      body: JSON.stringify({ 
        trip_id: tripId, 
        transcript, 
        resolve_mappings: resolveMappings,
        parsed_data: parsedData
      }),
    });
  }

  // Parses voice transcript without saving
  async parseVoiceTranscript(tripId: string, transcript: string): Promise<any> {
    return this.request<any>('/api/voice-expense/parse', {
      method: 'POST',
      body: JSON.stringify({ trip_id: tripId, transcript }),
    });
  }

  // Member Management APIs
  async addTripMember(tripId: string, memberData: { name: string; email?: string; phone?: string }): Promise<Member> {
    return this.request<Member>(`/api/trips/${tripId}/members`, {
      method: 'POST',
      body: JSON.stringify(memberData)
    });
  }

  async removeTripMember(tripId: string, memberId: string): Promise<void> {
    await this.request<void>(`/api/trips/${tripId}/members/${memberId}`, {
      method: 'DELETE'
    });
  }

  async approveJoinRequest(tripId: string, memberId: string): Promise<Member> {
    return this.request<Member>(`/api/trips/${tripId}/members/${memberId}/approve`, {
      method: 'POST'
    });
  }

  async joinTrip(tripId: string): Promise<Member> {
    return this.request<Member>(`/api/trips/${tripId}/join`, {
      method: 'POST'
    });
  }

  // Checks for duplicate expense items
  async checkDuplicate(tripId: string, data: { title: string; amount: number; date: string }): Promise<{ is_duplicate: boolean; message?: string }> {
    return this.request<{ is_duplicate: boolean; message?: string }>(`/api/trips/${tripId}/expenses/check-duplicate`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  }

  // Auto-categorizes expense title
  async categorize(title: string): Promise<{ category: string }> {
    const formData = new FormData();
    formData.append('title', title);

    const headers = { ...this.getHeaders() } as any;
    delete headers['Content-Type'];

    return this.request<{ category: string }>('/api/expenses/categorize', {
      method: 'POST',
      headers,
      body: formData
    });
  }

  async getDestinationImages(name: string): Promise<{ url: string; heroImage: string; gallery: string[]; photographer: string; source: string }> {
    return this.request<{ url: string; heroImage: string; gallery: string[]; photographer: string; source: string }>(`/api/images/destination?name=${encodeURIComponent(name)}`);
  }
}

export const api = new ApiService();
