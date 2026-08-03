# AI Smart Trip Planner & Expense Manager

A production-ready full-stack application built to simplify group travel. It features **Gemini AI Itinerary Generators**, destination exploration (hotels, restaurants, attractions), weather forecasting, multi-payer expense tracking, and a smart debt-settlement engine to calculate optimized balances in minimal transactions.

---

## Technical Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS (v4), Leaflet.js (Interactive Maps), Recharts (Expense Analytics).
- **Backend**: FastAPI, SQLAlchemy ORM, SQLite (local development fallback) / PostgreSQL (production), Pydantic v2 validation.
- **AI Integrations**: Gemini 1.5 Flash (Itineraries, Travel Recommendations, and Budget Suggestions), Ollama running Llama 3.2 3B (AI Chatbot, Voice Expense Parsing, OCR Receipt Structuring, Expense Categorization, and Settlement Explanations).
- **External Services**: Geoapify (Geocoding & Places), OpenTripMap (Tourist Sights), OpenWeather (Forecast).

---

## Project Structure

```text
trip-planner/
├── .env                  # Configuration keys & DB URL
├── docker-compose.yml    # Main docker stack setup
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI routers (auth, trips, expenses, chat)
│   │   ├── auth/         # JWT and password encryption helpers
│   │   ├── database/     # DB Session local and seeding logic
│   │   ├── models/       # Relational models (Users, Trips, Expenses, Caches)
│   │   ├── schemas/      # Pydantic schemas (Request / Response validation)
│   │   └── services/     # Third-party APIs & Settlement algorithm
│   ├── Dockerfile
│   └── requirements.txt
└── frontend/
    ├── app/              # Next.js App Router Pages
    ├── components/       # Leaflet Map, Recharts Budget graphs, splits form
    ├── services/         # Fetch API client wrapper
    ├── types/            # TypeScript models matching backend JSON
    └── Dockerfile
```

---

## Quickstart Guide

### Option 1: Running with Docker Compose (Recommended)

This runs the database, backend, and frontend concurrently.

1. **Start the containers**:
   ```bash
   docker-compose up --build -d
   ```

2. **Run Database migrations and seed test data**:
   ```bash
   docker-compose exec backend python -m backend.app.database.init_db
   ```

3. **Open the browser**:
   - Frontend: [http://localhost:3000](http://localhost:3000)
   - Backend API documentation (Swagger): [http://localhost:8000/docs](http://localhost:8000/docs)

---

### Option 2: Running Locally Standalone

If you prefer to run it without Docker, the backend will automatically fall back to a local SQLite database file (`trip_planner.db`).

#### 1. Backend Setup
1. Navigate to the root directory and create a virtual environment:
   ```bash
   py -3.10 -m venv .venv
   .venv\Scripts\activate
   ```
2. Install dependencies:
   ```bash
   pip install -r backend/requirements.txt
   ```
3. Initialize the database and populate seed data:
   ```bash
   python -m backend.app.database.init_db
   ```
4. Start the FastAPI server:
   ```bash
   uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

#### 2. Frontend Setup
1. Open a new terminal and navigate to the `frontend` folder:
   ```bash
   cd frontend
   ```
2. Install Node packages:
   ```bash
   npm install
   ```
3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
4. Access the web app at [http://localhost:3000](http://localhost:3000).

---

## Seed Data for Testing

To check out the workspace immediately, log in with the following seeded developer account:

- **Email**: `test@example.com`
- **Password**: `password123`

This account is pre-loaded with a group getaway trip to **Goa** featuring:
- **Members**: Rahul Sharma (you), Alice, Bob, and Charlie.
- **Seeded Expenses**:
  - *Hotel Stay* (₹16,000 paid by Rahul, split equally).
  - *Seafood Dinner* (₹6,000 paid by Rahul ₹4,000 & Alice ₹2,000, shared between Rahul, Alice, and Bob - Charlie did not participate).
  - *Taxi Ride* (₹1,500 paid by Bob, shared between Alice and Charlie).
- **Settlement Calculations**:
  - The system automatically calculates that **Alice** owes Rahul ₹4,750, **Charlie** owes Rahul ₹4,750, and **Bob** owes Rahul ₹4,500 to resolve all debts.

---

## 🏗️ Extended Architecture (Hybrid Llama 3.2 3B & Gemini)

The application features a hybrid AI architecture separating local/confidential AI features from high-context generation tasks.

### Architecture Diagram
```mermaid
graph TD
    subgraph Frontend [Next.js Client]
        UI[UI Workspace]
    end

    subgraph Backend [FastAPI Server]
        API[API Endpoints]
        AIS[AIService Facade]
        OCR[OCRService]
        SCR[ScraperService]
        
        API --> AIS
        API --> OCR
        API --> SCR
    end

    subgraph local_ai [Local Offline AI]
        OLLAMA[Ollama Llama 3.2 3B]
        WHISPER[OpenAI Whisper]
        PADDLE[PaddleOCR]
    end

    subgraph cloud_ai [Cloud AI & API Services]
        GEMINI[Gemini 1.5 Flash]
        GEOAPIFY[Geoapify Places API]
        OTM[OpenTripMap API]
        WEATHER[OpenWeather API]
    end

    subgraph Database [PostgreSQL / SQLite]
        DB[(SQL Relational Tables)]
    end

    UI -- HTTP Requests --> API
    AIS -- Core Routing --> OLLAMA
    AIS -- Itinerary/Recommendations Routing --> GEMINI
    OCR -- Text Extraction --> PADDLE
    SCR -- Web Scraping Fallback --> DB
    API --> DB
```

### Core Services Layer Descriptions
1. **AIService**: Central facade managing LLM call routing. Automatically directs chatbot queries, voice parsing, OCR text structuring, categorizations, title generation, and settlement explanations to Ollama (Llama 3.2 3B), and directs itinerary planning, budget suggestions, and travel recommendations to Gemini.
2. **OllamaService**: Communicates with the local Ollama daemon using Llama 3.2 3B.
3. **GeminiService**: Handles itinerary planning, budget suggestions, and recommendations.
4. **WhisperService**: Handles local transcription of voice recordings.
5. **OCRService**: Orchestrates PaddleOCR and EasyOCR to convert receipt images to text.
6. **ScraperService**: Scrapes public travel pages for hotels, restaurants, attractions, activities, and travel images when external APIs return insufficient data.
7. **WeatherService**: Serves and caches daily forecasts inside the local database.
8. **PlacesService**: Integrates API calls and Scraper fallbacks to fetch accommodation and food places.

---

## 🗄️ Extended Database Schemas

We extended the schema with normalized tables to manage scraped assets, chat histories, audits, and OCR logs:
- **`hotels`**: Stores hotel names, ratings, addresses, prices, and source ("api" or "scraper").
- **`restaurants`**: Stores food joints, ratings, and cuisines.
- **`tourist_places`**: Stores scenic destinations, ratings, images, and descriptions.
- **`weather_caches`**: Caches daily forecasts per trip.
- **`voice_logs`**: Logs voice recording files, transcriptions, and parsing metadata.
- **`ocr_receipts`**: Stores scanned receipt files, raw scanned text, and structuring responses.
- **`chat_history`**: Holds chatbot logs.
- **`scraped_data`**: Stores raw scraped page results to prevent duplicate scrapers.
- **`ai_responses`**: Central log of prompts, feature triggers, and models used for system auditing.

---

## 🛠️ Service Setup & Installation Instructions

### 1. Ollama (Llama 3.2 3B)
1. **Download & Install Ollama**:
   - Download the app for your OS (Windows, macOS, or Linux) from [ollama.com](https://ollama.com) and run the installer.
2. **Pull the Llama 3.2 3B model**:
   Open a terminal and download the model:
   ```bash
   ollama pull llama3.2:3b
   ```
3. **Verify the installation**:
   List your local models:
   ```bash
   ollama list
   ```
   You should see `llama3.2:3b` in the output.
4. **Backend Configuration**:
   Ensure your `.env` contains the correct Ollama URL and model name:
   ```env
   AI_PROVIDER=llama
   OLLAMA_URL=http://localhost:11434
   OLLAMA_MODEL=llama3.2:3b
   ```

### 2. OpenAI Whisper (Speech-to-Text)
1. **FFmpeg Setup**: Install FFmpeg on your system so that audio decoding works:
   - **Windows (winget)**: Run `winget install Gyan.FFmpeg` in PowerShell.
   - **Windows (Chocolatey)**: Run `choco install ffmpeg` in PowerShell.
   - **macOS**: Run `brew install ffmpeg` via Homebrew.
   - **Linux**: Run `sudo apt-get install ffmpeg` (Debian/Ubuntu) or `sudo dnf install ffmpeg` (Fedora).
2. **Torch, Torchaudio, Torchvision, and Whisper Python packages**: Install the required Python packages in your virtual environment:
   - On Windows:
     ```bash
     .venv\Scripts\pip install torch torchaudio torchvision openai-whisper
     ```
   - On macOS/Linux:
     ```bash
     .venv/bin/pip install torch torchaudio torchvision openai-whisper
     ```

### 3. PaddleOCR (OCR Receipt Engine)
1. Install requirements:
   ```bash
   pip install paddlepaddle paddleocr
   ```

### 4. Scraper Module
The Scraper module uses `httpx` for parsing pages. It requires no separate system dependencies. All scraped items are cached automatically.

---

## 🔍 Troubleshooting & Optimization Guide

### 1. Ollama Connection Issues
- **Error**: `Ollama is not running. Start Ollama and try again.`
- **Reason**: The Ollama background service is not running, or is listening on a different port.
- **Resolution**:
  1. Make sure you start the Ollama application. You should see the Ollama icon in your taskbar/system tray.
  2. Verify that the Ollama server is running by opening `http://localhost:11434` in your browser. It should display `"Ollama is running"`.
  3. If your system runs Ollama on a custom port, update the `OLLAMA_URL` variable in your `.env` file accordingly.

### 2. Model Not Found
- **Error**: `Model 'llama3.2:3b' is not installed. Start by running: ollama pull llama3.2:3b`
- **Reason**: The model has not been downloaded or is named differently in your local store.
- **Resolution**: Run `ollama pull llama3.2:3b` in your terminal to download the 3B parameter Llama 3.2 model.

### 3. Running on an 8 GB RAM Laptop (Performance Recommendations)
- This project is optimized to run on an 8 GB RAM laptop:
  - We use the **Llama 3.2 3B** model (`llama3.2:3b`), which has a tiny memory footprint (~2.0 GB) and high throughput, leaving enough RAM for Next.js, FastAPI, and PostgreSQL.
  - Do **NOT** pull or load larger models such as `llama3.1:8b` or `llama3:70b` on an 8 GB machine, as they will cause severe swapping and make your laptop unresponsive.
  - If you experience slow processing times, close other resource-heavy applications (like Google Chrome tabs or heavy IDEs) while running Ollama.
