# ShifaCare Clinic Booking Assistant

Team: TODO (Team ID, name) | Members: Monum Hashmi, Hafsa Mubeen
Live link: TODO | Video: TODO

Stack: Next.js, PostgreSQL (Supabase), Vercel.

## Run it
1. `npm install`
2. Copy `.env.example` to `.env` and fill it in.
3. `npm run db:setup` creates the tables, logins and demo data.
4. `npm run dev`, then open http://localhost:3000
5. `npm run test:api` checks the booking rules. `npm run test:chat` sends judge-style messages through the real AI. Both reset the demo data.

## Environment variables
`DATABASE_URL`, `SESSION_SECRET`, `CLINIC_TODAY`, `CLINIC_TIME`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`

## Demo logins (password `Demo123!`)
reception@, bilal@, usama@, rabia@, hira@, nadia@, kashif@, amna@ (all `shifacare.example`)

## How the chat works
1. `lib/phrases.ts` handles emergencies and a typed yes or no in plain code, without AI.
2. `lib/ai.ts` sends the message to the AI once. The AI returns only JSON: intent, doctor, date, time, language. It never sees other patients' data and cannot change anything.
3. `lib/chat.ts` checks that request with the booking rules, streams the loading steps and replies with a confirmation card or free slots.
4. If the first model fails, the next one is tried: OpenRouter (two models), then Groq.

## How a booking works
1. `lib/booking.ts` checks the request: working day, hours, 30-minute slot, not in the past, still free.
2. `propose()` saves a pending request. No appointment changes.
3. `confirmProposal()` checks again and saves in one transaction.
4. A unique index on (doctor, start) for BOOKED rows blocks double booking even if two patients confirm together.

## Known limitations
TODO
