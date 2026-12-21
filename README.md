# CodeBharat · Kya banna hai?

**AI career guide for Indian students.** Ask in English, Hindi or Hinglish and get answers in your language. Drag skill stickers to discover careers, compare IITs/NITs with real Reddit reviews, learn free on NPTEL & eBooks, find nearby libraries, and practise voice mock interviews. Next.js + Gemini + Firebase.

![Next.js](https://img.shields.io/badge/Next.js-black?style=flat-square&logo=next.js)
![Gemini](https://img.shields.io/badge/Gemini-AI-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-orange?style=flat-square&logo=firebase&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)

---

## What makes it different

### 1. Ask in your own language
Type your goal in English, Hindi or Hinglish and the AI replies in the same language and script. A scrolling strip of careers in five Indian languages runs across the home page. Tap one and the answer comes back in that language.

### 2. Skill stickers, not forms
Drag stickers like **SQL**, **Figma** or **Kali Linux** around the page. Tap one to see the career it leads to (Data Analyst, UX Designer, Cyber Security Expert) and get your first week's plan. You start from a skill you've heard of and find the career, not the other way round.

### 3. Designed to feel desi
A sticker-book look in haldi, rani pink and peacock on graph paper, with fonts for Devanagari, Tamil, Telugu and Bengali. It feels like a student's notebook, not a corporate dashboard.

### 4. Indian data, not American
- Compare **IITs, NITs, IIITs and BITS** with real student reviews from Reddit
- Free **NPTEL** courses alongside YouTube and Coursera
- Millions of free **eBooks** from Internet Archive, for students who can't buy textbooks

### 5. Libraries near you
Finds libraries on a map and sorts them by distance. Many students don't have a quiet place to study at home.

### 6. Practise out loud
A **voice mock interviewer** and **English practice** help students from Hindi- or regional-medium schools get through their first interview with confidence.

### 7. Keeps working when the AI is busy
If Gemini hits its quota or is overloaded, CodeBharat falls back straight to a fast lite model, so answers keep coming, even on slow connections.

---

## All tools

| Find your path | Get job-ready | Learn | Stay in the loop |
|---|---|---|---|
| Career navigator | Resume builder (ATS score) | Study helper | AI calendar |
| Careers for you | Interview prep | Skill picks with videos | Career updates |
| Skill gap | Voice mock interview | Free courses | Tech and jobs news |
| Week-by-week roadmap | English practice | eBooks | College compare |
| Career graph | Find a mentor | Libraries near you | Student community |

There is also a React Native mobile app in [`apps/mobile`](apps/mobile).

---

## Tech stack

- **Frontend:** Next.js 15 (App Router), React, TypeScript, Tailwind CSS, shadcn/ui
- **AI:** Google Gemini through Genkit, with automatic fallback to a lite model
- **Backend:** Firebase Auth, Firestore, Cloud Functions, Firebase App Hosting
- **APIs:** Google Maps, Google Calendar, Google Custom Search, YouTube, NewsAPI, Reddit, Internet Archive
- **Mobile:** Expo / React Native with NativeWind

---

## Getting started

### Prerequisites
- Node.js 22+
- A Firebase project (Auth + Firestore enabled)
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Clone and install
```bash
git clone https://github.com/ayman-43/CodeBharat.git
cd CodeBharat
npm install
```

### 2. Add environment variables
Create `.env.local` in the project root:

```bash
# Firebase
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# Gemini (required)
AI_PROVIDER=googleai
GEMINI_API_KEY=
GOOGLE_GENAI_API_KEY=
# GEMINI_MODEL_NAME=gemini-flash-latest   # optional override

# Optional: turn on the tools that need them
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=          # Libraries near you
NEXT_PUBLIC_GOOGLE_CLIENT_ID=             # Calendar sync
GOOGLE_CLIENT_SECRET=
NEXT_PUBLIC_GOOGLE_SEARCH_API_KEY=        # Find a mentor
NEXT_PUBLIC_GOOGLE_SEARCH_ENGINE_ID=
YOUTUBE_API_KEY=                          # Course videos
NEWS_API_KEY=                             # News
```

The app runs with just Firebase and Gemini. The optional keys switch on the tools listed next to them.

### 3. Deploy Firestore rules
```bash
firebase deploy --only firestore:rules
```

### 4. Run
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### Production build
```bash
npm run build
npm start
```

---

## Project structure

```
src/
  app/            Pages and API routes (one folder per tool)
  ai/             Genkit setup and AI flows (Gemini + fallback)
  components/
    cb/           Home page, top bar, stickers, language ticker
    ...           Components for each tool
  lib/tools.ts    The list of tools shown in the menu and home page
apps/mobile/      React Native (Expo) app
functions/        Firebase Cloud Functions
docs/             Feature and setup notes
```

---

## Acknowledgments

CodeBharat builds on the open-source [CareerLens](https://github.com/balaraj74/CareerLens) project by Balaraj R.

## License

[MIT](LICENSE)
