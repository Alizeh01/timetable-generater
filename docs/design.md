# Design

GitHub shows the Mermaid diagrams below as pictures.

## Use cases

```mermaid
flowchart LR
  U([Coordinator])
  AI([AI service])
  subgraph App[Smart Timetable]
    A(Manage courses, instructors, rooms, sections)
    B(Set days and time slots)
    C(Generate timetable)
    D(View timetable)
    E(Edit a class)
    F(Ask the assistant)
    G(Approve timetable)
    H(Save and export)
    V(Validate constraints)
  end
  U --- A & B & C & D & E & F & G & H
  F --- AI
  C -. includes .-> V
  E -. includes .-> V
  F -. includes .-> V
  G -. includes .-> V
```

## Classes and modules

Records are plain objects, which React state and JSON storage handle directly. Operations are functions grouped in modules.

```mermaid
classDiagram
  class Course { id; code; title; sessions; instructorId; sectionId; lab }
  class Instructor { id; name; unavailable[] }
  class Room { id; capacity; type }
  class Section { id; size }
  class Slot { id; start; end }
  class Entry { id; courseId; instructorId; roomId; day; slotId }
  class Validator {
    <<module>>
    findConflicts(entries, data)
    validateTimetable(entries, data)
    reviewChanges(entries, changes, data)
  }
  class Scheduler {
    <<module>>
    generateTimetable(data, options)
    findAlternatives(id, entries, data)
    suggestImprovements(entries, data)
  }
  class Assistant {
    <<module>>
    askGroq(message, entries, data)
    parseManualReply(text)
    interpret(message, entries, data)
  }
  Course "*" --> "1" Instructor
  Course "*" --> "1" Section
  Entry "*" --> "1" Course
  Entry "*" --> "1" Instructor
  Entry "*" --> "1" Room
  Entry "*" --> "1" Slot
  Scheduler ..> Validator
  Scheduler ..> Entry : creates
  Validator ..> Entry : checks
  Assistant ..> Validator : proposals checked by
```

## Data

The project is one JSON object in the browser's `localStorage`, and in the exported project file:

```
{ data: { days[], slots[], instructors[], rooms[], sections[], courses[] },
  entries: [{ id, courseId, instructorId, roomId, day, slotId }],
  approved: { entries, at, stamp } | null }     // not included in the exported file
```

- An entry ID is `<courseId>#<n>`, so a session keeps its identity before and after it is placed.
- Availability is stored as `"Day|slotId"` exceptions, so new days and slots start as available.
- `approved` is a separate copy. Edits change `entries` only.
- Imported files are checked by `projectError()` before use.

## Main flow

```mermaid
flowchart TD
  A[Enter records] --> B{Input valid?}
  B -- No --> A
  B -- Yes --> C[Generate: place hardest session first, backtrack on dead ends]
  C --> D{All sessions placed?}
  D -- No --> E[Show unplaced sessions and reasons] --> F
  D -- Yes --> F[Show timetable]
  F --> G[Manual edit or assistant proposal]
  G --> H{reviewChanges: any conflict?}
  H -- Yes --> I[Reject and show reasons] --> F
  H -- No --> J[Save as draft] --> K{Complete and conflict-free?}
  K -- No --> F
  K -- Yes --> L[Approve] --> M[Export CSV or PDF]
```

## Decisions

- **One set of rules.** `validator.js` is the only file that defines constraints. The generator, dialog, drag and drop, and assistant all call it.
- **Backtracking with forward checking.** After each placement, places that now clash are removed from the remaining sessions. If a session has none left, the search steps back. It stops after 1.2 seconds and keeps the best conflict-free partial result.
- **Soft preferences.** Among legal places, the generator spreads a course over different days, balances each section's days, avoids gaps and picks a room close to the section size.
