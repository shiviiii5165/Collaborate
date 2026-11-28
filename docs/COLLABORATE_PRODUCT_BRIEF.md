# Collaborate: complete product brief

Source: the Collaborate code as of 2026-11-28 (API `apps/api/src/server.ts`, `src/modules/*`,
`packages/domain`). Everything below describes what the product actually does today. Where
something is not live yet, it says so.

---

## 1. What Collaborate is, in one line

A professional network for people who build with AI (engineers, researchers, designers, students,
founders) where you find the right person to work with, see **why** they are a good match, connect
with a note, and talk.

Tagline in use: **"Great work begins with the right people."**

It is one of three AI Tathastu apps, sharing one account:

| App | What it is for |
|---|---|
| **AI Tathastu** (aitathastu.com) | Your skills, evidence (GitHub, LeetCode, HackerRank, resume), career direction, learning |
| **Avsar** (avsar.aitathastu.com) | Jobs and internships, with a fit check |
| **Collaborate** (collaborate.aitathastu.com) | People: find collaborators, mentors, co-founders; share work |

## 2. The motive (why it exists)

- Generic networks rank people by followers, titles and who you already know. Students and
  independent builders without contacts lose out.
- Collaborate ranks people by **whether they can actually help with what you are trying to do**,
  using evidence of skill (real projects, verified skills from AI Tathastu), not claims.
- Every suggestion comes with its reasons. No black box. The match score is explicitly "a relative
  ranking, not a probability".
- It stays safe: no cold spam (messages only between connections), protection for under-18s,
  verified profiles, moderation.

## 3. Who it is for

- AI/ML engineers, data scientists, LLM/agent builders, researchers
- Students (including under-18, with special protection)
- Designers, full-stack developers, writers, product people on AI projects
- Founders looking for co-founders; people offering or seeking mentorship
- People with a project who need specific skills on it

The matching knows 20 AI career directions from AI Tathastu, e.g. ML Engineer, Data Scientist,
Generative AI Engineer, LLM Application Engineer, MLOps, AI Agent Engineer, NLP, Computer Vision,
Speech AI, Robotics AI, AI Researcher, AI Safety/Evaluation, Edge/Federated AI.

---

## 4. Everything a member can do

### 4.1 Sign in and profile
- **Sign in with AI Tathastu** (one account across all three apps). New users create the AI Tathastu
  account in the same flow.
- **Profile is filled automatically** from AI Tathastu (only what the member consented to share
  there):
  - skills, with level (e.g. Proficient, Advanced) and whether AI Tathastu **verified** them
  - achievements, certifications, publications (shown as the member's own claims, never as verified)
  - GitHub: number of repositories, most recently updated repos with languages and stars
  - LeetCode / HackerRank: problems solved (easy/medium/hard), contest rating, link to profile
  - career direction (target role) and the member's strongest skills for it
- Members can also edit their own profile: headline, about, location, photo, banner, skills,
  projects, experience, education, AI specialisations, collaboration interests, social links.
- They can **hide** individual imported skills, and choose what auto-syncs (projects, skills,
  achievements). Changes on AI Tathastu flow in automatically.
- "Development areas" (skills the member still needs for their goal) are shown **only to the member**,
  never to others.

### 4.2 Discover people
- Search by name, skill or topic; filter by skill; results load page by page.
- **"People you may know"** recommendations, with categories:
  similar expertise · complementary expertise · project collaborators · domain specialists ·
  mentors · co-founders.
- **Find collaborators for one of my projects**: pick your project, see who could contribute.
- Every recommendation shows **why**: shared skills, skills that complement yours, the skill from
  your goal they can help with (and the evidence, e.g. "Advanced, verified on AI Tathastu"), shared
  interests, mutual connections, a suggested way to collaborate, and what is unknown.
- Controls: dismiss a suggestion, or hide yourself from everyone's recommendations.

### 4.3 Connect
- Send a connection request with an **introduction note** (up to 500 characters).
- Accept, decline, withdraw, disconnect. Block and unblock.
- Save (bookmark) profiles to revisit later.

### 4.4 Messages
- One-to-one chat, **only between accepted connections**. No cold messages, ever.
- Real-time delivery, unread counts, read receipts.
- Every new connection appears in Messages straight away, ready for the first message.
- Up to 4,000 characters per message.

### 4.5 Feed (posts)
- Post types: **update, project, research, question, achievement, opportunity, poll**.
- Text up to 3,000 characters, up to 5 topics (#tags), up to 4 attachments: images (10 MB),
  video (100 MB), PDF (20 MB), or links. Polls: 2–4 options, open 1–14 days.
- Like, comment (1,500 chars), repost, share link, save, vote, report. Edit or delete your own.
- Feed tabs: For you · Latest · Research · Projects · Discussions · Opportunities · Saved.
- Trending topics.
- **Post analytics** for the author: impressions (counted only when a post is really seen: half on
  screen for a second), reach, engagement.

### 4.6 EORA assistant (in the right rail)
A simple guide built only from the member's own data (no invented facts):
- suggests collaborators with reasons
- says what is missing from your profile to be matched better
- finds members who mentor in your interests
- summarises your strongest focus areas

### 4.7 Notifications
Connection requests and acceptances, messages, post activity (likes, comments), verification
results, system notices. Members choose which ones they get.

### 4.8 Settings and control over your data
- Profile visibility setting; contact details visible to **connections only** or **hidden**.
- Notification preferences, AI Tathastu sync preferences.
- **Download all my data** (profile + connections).
- **Delete my account**: name, photo, email, skills, everything identifying is erased, all sessions
  end.

### 4.9 Verification
Members can request a **Verified** badge: identity, institution, or organisation. An admin reviews
the evidence and approves or rejects.

---

## 5. How data is seen (privacy model)

| Data | Who can see it |
|---|---|
| Name, headline, photo, about, skills, projects, experience, education, interests | All **signed-in** members. Not visible to the public / logged-out visitors. |
| Skills, GitHub and LeetCode details imported from AI Tathastu | Signed-in members, and only what the member consented to share on AI Tathastu. Hidden skills are not shown. |
| Contact details / social links | Only accepted connections (or nobody, if the member chooses "hidden") |
| Email address | **Never** shown to other members |
| "Development areas" (skills you lack for your goal) | Only you |
| Posts | All signed-in members, except people you blocked / who blocked you |
| Messages | Only the two people in the conversation |
| Under-18 profiles | Only other under-18 members (or safeguarding-approved people). Adults cannot contact them. |

Other rules:
- Blocking works both ways: profile, posts and messages disappear.
- A post reported by 3 different members is hidden until a moderator reviews it.
- Fair-use limits stop spam (e.g. connection requests and messages per hour/minute).
- Test and demo accounts are never shown to real members.

---

## 6. Plans

| | Free | Premium |
|---|---|---|
| Full-profile views of other members | **3 different people per day** (resets daily, India time) | Unlimited |
| Everything else (discover, connect, message, post) | Yes | Yes |
| Listed extras | — | Deeper matching explanations, advanced filters |
| Price shown in the app | — | **₹799 / month** |

**Important:** payment is **not live in production**. There is no payment gateway connected yet, so
nobody can actually buy Premium today. Don't promote Premium on the landing page until payment works.

---

## 7. Benefits, by audience (raw material for landing copy)

**For a student / fresher**
- Get found for what you can do (verified skills, real projects), not who you know.
- Find a mentor who actually mentors in your area.
- Safe: under-18 protection, no unsolicited messages.

**For a builder with a project**
- Find people with the exact skills your project is missing, and see the evidence.
- Post the project or an opportunity; the right people see it in "For you".

**For a founder**
- Find co-founders and early team members, filtered by intent ("co-founder", "startup").

**For a researcher**
- Research posts get their own tab; find domain specialists.

**For everyone**
- One account with AI Tathastu and Avsar; profile builds itself.
- Every suggestion explains itself.
- Inbox without spam.
- You own your data: export or delete any time.

---

## 8. What makes it different (proof points you can honestly claim)

1. **Explained matches**: every suggestion lists its reasons; score is a ranking, not a "93% match".
2. **Goal-first matching**: someone who can help with *your* goal ranks above someone who simply has
   the same title as you.
3. **Evidence over claims**: skills verified by AI Tathastu from real work count more than listed ones.
   Generic skills everybody lists (e.g. Python) count less.
4. **No cold spam**: messages only after both people agree to connect.
5. **Fair feed**: the "For you" feed ranks by relevance and freshness, gives new voices and people
   outside your network a place (every 4th slot), and never shows the same author twice in a row.
6. **Student safety** built into the rules, not bolted on.
7. **Your data is yours**: download or delete it; contact details go only to your connections by default.

## 9. Things NOT to claim on the landing page

- Member counts, "thousands of builders", testimonials: there are no real numbers yet. Don't invent them.
- "End-to-end encrypted" messages: messages are protected in transit and stored on the server, not
  end-to-end encrypted. (The old login page said this; it was inaccurate.)
- Premium purchase (not live, see §6).
- "AI-powered matching" in the sense of a language model: matching is deterministic rules over profile
  evidence. "Explained matching" or "smart matching" is accurate.
- Publicly browsable profiles: logged-out visitors can't see anyone's profile.

## 10. The sign-in journey (for the landing page buttons)

1. Visitor lands on collaborate.aitathastu.com → sees the landing page.
2. Clicks **Sign in / Get started** → sign-in screen with one button: **Continue with AI Tathastu**.
3. Has an AI Tathastu account → signs in there → back to Collaborate, signed in.
   No account → creates it on AI Tathastu in the same flow → back to Collaborate, signed in.
4. First visit: profile is created automatically from AI Tathastu.
5. Returning members skip the landing page and go straight into the app.

## 11. Brand notes

- Name is written **Collaborate.** (with the full stop).
- Current brand colour: indigo/violet (#4F46E5). Sister-app palettes: AI Tathastu uses coral
  (#FF5A5F) on slate; Avsar uses ivory, navy, orange and lavender with a serif headline font.
- Tone used across the apps: plain, direct, short sentences (Avsar: "Every Dream Deserves a Chance").
