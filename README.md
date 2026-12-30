# Smart University Timetable Generator

A web app that builds a weekly university timetable, lets you edit it by hand or with an AI assistant, and blocks every change that would cause a scheduling conflict.

Built for **CSE-301 Software Construction and Development**, UIT University, Fall 2026.

![Weekly timetable with an AI suggestion waiting for confirmation](docs/screenshots/timetable.png)

## Contents

- [Quick start](#quick-start)
- [Features](#features)
- [Scheduling rules](#scheduling-rules)
- [AI assistant](#ai-assistant)
- [Demonstration](#demonstration)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Limitations](#limitations)

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or later.

```bash
npm install
npm run dev
```

Open the address shown in the terminal, usually http://localhost:5173. Sample data is already loaded, so you can select **Generate timetable** straight away.

**To use the AI assistant**, copy `.env.example` to `.env.local`, add a key from the [Groq console](https://console.groq.com/keys), and restart the app:

```
GROQ_API_KEY=your-key-here
```

Everything else works without a key.

| Command | Purpose |
|---|---|
| `npm run dev` | Start the app for development |
| `npm test` | Run the unit tests |
| `npm run build` | Create the production files in `dist/` |
| `npm run preview` | Serve the production files locally |

## Features

| Requirement | What the app does |
|---|---|
| FR-01 Courses | Add, view, edit and remove courses, with weekly classes, instructor, section and laboratory need |
| FR-02 Instructors | Register instructors, see their courses, and set the slots when they are available |
| FR-03 Classrooms | Register rooms with capacity and type |
| FR-04 Scheduling slots | Choose working days and add time slots of any length |
| FR-05 Generate | Build a full week in one step; a class that cannot be placed is listed with the reason |
| FR-06 View | Weekly grid for all sections, or for one section, instructor or classroom |
| FR-07 Edit | Select a class to change its day, time, room or instructor, or drag it to another slot |
| FR-08 Validate | Reject invalid edits and explain why; approve only a complete timetable without conflicts |
| FR-09 Save and export | Save automatically in the browser; export CSV, PDF (through the print dialog) or a project file |

An approved timetable is kept as a separate copy. Later edits create a draft, and you can restore the approved version while it still fits the records.

## Scheduling rules

| Rule | Example of a rejected change |
|---|---|
| An instructor teaches one class at a time | Dr. Ayesha Khan is given both sections on Tuesday at 09:00 |
| A classroom hosts one class at a time | Two courses are placed in R-101 at the same time |
| A section attends one class at a time | BSCS-5A has SCD and COAL together |
| The instructor must be available | Dr. Sana Malik is scheduled on Wednesday |
| The room must seat the whole section | 45 students are placed in R-102, which seats 40 |
| A laboratory course needs a laboratory | SCD Lab is placed in a lecture room |

Start and end times are compared, so slots that overlap only partly are also caught. All rules are in one file, [`src/domain/validator.js`](src/domain/validator.js). The generator, manual edits, drag and drop, and the AI assistant all use it.

![An edit rejected because the room is too small](docs/screenshots/edit-blocked.png)

## AI assistant

Type a request such as *"Move the SCD lecture of BSCS-5A to Thursday afternoon"*. Roman Urdu also works.

| Source | How it works | Uses AI |
|---|---|---|
| **Groq AI** | Sends the request and timetable data to `openai/gpt-oss-120b` on Groq | Yes |
| **Any AI chat** | Copies a prompt for any AI tool; you paste the answer back | Yes |
| **Offline** | Matches simple commands with fixed rules | No |

### How suggestions are validated

```mermaid
flowchart LR
  A[Your request] --> B[AI suggests changes as JSON]
  B --> C{App checks every rule}
  C -- Conflict --> D[Apply is disabled and the reasons are shown]
  C -- No conflict --> E[You review the old and new place]
  E -- Apply --> F[Saved as a draft]
  E -- Discard --> G[Nothing changes]
```

- **The AI only suggests.** Nothing changes until you select **Apply**.
- **The app decides what is valid.** AI suggestions pass the same check as manual edits. If a Groq suggestion breaks a rule, the app sends the reasons back once for a correction, then checks the answer again.
- **The approved timetable is never overwritten.** An applied suggestion becomes a draft.

The prompt is in [`src/ai/prompt.js`](src/ai/prompt.js) and the Groq request in [`src/ai/groq.js`](src/ai/groq.js).

### API key and privacy

The key stays in `.env.local`, which Git ignores. The Vite server adds it to each request, so it never reaches the browser. Groq receives the timetable data, including instructor names.

## Demonstration

1. **Generate:** select **Generate timetable**, then **Approve**.
2. **Edit:** drag a class. Green cells are allowed and striped cells are not.
3. **Conflict detection:** open a BSCS-5A lecture and choose room R-102. The app explains that the room is too small, and the change cannot be saved.
4. **AI:** ask the assistant to move a class, compare the old and new place, and select **Apply**.
5. **AI validation:** ask *"Free up Friday completely"*. Large requests sometimes produce a conflict, which the app blocks.
6. **Restore and export:** select **Restore approved timetable**, then export from the **File** menu.

## Testing

```bash
npm test
```

The 39 unit tests use [Vitest](https://vitest.dev) and run without a browser or an API key.

| File | Covers |
|---|---|
| `validator.test.js` | Every scheduling rule, partial overlaps, rejected and accepted edits |
| `scheduler.test.js` | Complete timetables for 25 random seeds, and cases with no complete solution |
| `assistant.test.js` | Offline commands and pasted AI answers |
| `groq.test.js` | Corrections, rate limits and key errors, using simulated responses |
| `records.test.js` | Input checks, imported files and CSV export |

## Project structure

```
├── src/
│   ├── domain/        Scheduling rules, generator, input checks, storage
│   ├── ai/            Prompt, Groq request, offline commands
│   ├── components/    Screens
│   └── data/          Sample data
├── tests/             Unit tests
├── docs/              Requirements, design and screenshots
└── vite.config.js     Build settings and the Groq connection
```

**Technology:** React, Vite, Zod, Vitest, and Groq for AI.

**Design documents:** [requirements analysis](docs/requirements.md), and [design](docs/design.md) with the use case diagram, class diagram, data design and flowchart.

## Limitations

- Data is stored in one browser. There are no accounts or shared timetables; use a project file to move data to another computer.
- Each class fills one time slot. For a longer class, add a longer slot.
- **Groq AI** works through `npm run dev` or `npm run preview`, not on static hosting such as GitHub Pages.
- Groq limits requests per minute. The app waits and retries when the wait is 30 seconds or less.
