# TORI 01 — Guardian of the Tori Universe

## Setup

### 1. Get a free Groq API key
- Go to console.groq.com
- Sign up with Google
- Create an API key
- Copy it

### 2. Install dependencies
```bash
npm install
```

### 3. Run locally
```bash
# Create .env file
cp .env.example .env
# Add your Groq API key to .env

# Start server
npm start
# Open http://localhost:3000
```

## Deploy to Vercel

### 1. Install Vercel CLI
```bash
npm install -g vercel
```

### 2. Deploy
```bash
vercel
```

### 3. Add your Groq API key to Vercel
```bash
vercel env add GROQ_API_KEY
# paste your key when prompted
```

### 4. Redeploy
```bash
vercel --prod
```

## File Structure
```
tori-app/
  api/
    server.js      ← 3-layer backend (Groq + emotion system)
  public/
    index.html     ← Landing page
    connect.html   ← Wallet connect
    arena.html     ← Fight page
    backstory.html ← Backstory
    arena.js       ← Frontend game logic
    tori.png
    backstory.png
    icon_1.png
    icon_2.png  
    icon_3.png
    tori-hero.mp4
    tori_theme.mp3
  vercel.json      ← Deployment config
  package.json
```

## How the 3-Layer System Works

**Layer 1 — Tori Response**
Groq generates Tori's personality response using a strong system prompt with dynamic emotion state injection.

**Layer 2 — Style Checker**
Backend checks if the response broke character (said "As an AI" etc). If yes, regenerates up to 3 times. Falls back to hardcoded Tori lines if all fail.

**Layer 3 — Win Validator**
A SEPARATE Groq call asks objectively: "Did Tori admit he's not a real guardian? YES or NO." This is the actual game logic.

**Emotion System**
Each conversation tracks: confidence, irritation, panic, egoDamage. These evolve based on what the player says and get injected into Tori's prompt — making him progressively more dramatic.

**Near-Win Detection**
When emotion scores hit certain thresholds, the UI shows warning banners: "Tori instability detected" etc. Creates addiction.
