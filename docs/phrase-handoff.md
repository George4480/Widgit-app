# Phrase handoff: Notation → Practise the rhythm

> Phase 1 of the owner's brief "See Song — Unified Musical Phrase Architecture" (20 December 2026): "Four environments.
> One musical language. No compulsory workflow." Phase 0 (the audit) is the matrix below. Phases 2 to 7 are a roadmap:
> nothing here builds them, and their constraints are recorded at the end.
>
> Since 28 December the buttons named here are pictures. Under the stave there is one, Practise, which opens this view;
> its way on to the pitches is at its top. In the view: Play (Stop while it sounds), Beat and Close. The names used
> below are what a screen reader is told, but for two: the first is now "Practise the tune", and the last "Close: back to
> the tune".

## What a teacher can do

On Notation's Create (`/resource-creator-notation/`), write a tune on the stave and choose **Practise the rhythm**. A view
opens over the stave with the whole tune's rhythm, without its pitches: bar by bar, each beat struck, held or resting,
and a note held over a barline marked with the bar it was struck in. **Play rhythm** sounds it as Rhythm sounds its
cards, a count-in and then each note once, and rings each beat as it is heard. **Play the steady beat** adds a click on
every beat, for this view only. **Back to the tune**, Escape or the browser's Back closes the view and stops the sound;
the stave is as it was, with its notes, spelling, blue box and Undo. Nothing sounds until Play is pressed. The stave has
no selection yet, so the whole tune is shown. Rhythm itself is unchanged and opens without Notation.

## Capability matrix

| Part | Where | Verdict | Why |
|---|---|---|---|
| The stave and its tune | `src/notation/stave-board.ts`, `src/workspace/stave-maker.ts` | reuse | The source: read, never written. |
| Tune → `PitchDefinition` | `musicOf` in `src/teach/compile-stave.ts` | reuse | Validated by `parsePitch`, with the board's tempo, metre and count-in. Its event ids are `note-1`, `note-2` … by position. |
| `PitchDefinition` → `RhythmDefinition` | `toRhythm` in `src/music/pitch.ts` | reuse | Keeps each event's id and beats, the tempo, metre and count-in; a note has one onset, a rest none. |
| Musical time → seconds | `schedule` in `src/music/rhythm.ts` | reuse | Positions stay in beats (onsets as fractions of a beat from the event's start) until sound is scheduled. |
| Each beat struck, held or resting | `beatCellsOf` in `src/music/beat-cells.ts` | add | Rhythm's cards cannot draw this (next rows); a strip of whole beats can, faithfully. Pure, so it is tested without a page. |
| Rhythm's sounds for a given rhythm | `phraseTrack` in `src/exercises/sound.ts` | extend | Rhythm's count-in (`countInOf`: woodblock knocks when the tune is shorter than the count-in), its voice rule (hum when a sound lasts more than a beat, else clap) and its gains, for an authored rhythm, not a generated round. |
| Playing, and cues in time with it | `Player` in `src/exercises/player.ts` | reuse | One sound at a time: a new sound, or Stop, ends the one before and its cues. |
| The view | `src/workspace/rhythm-practice.ts`, `#rhythm-practice` in `resource-creator/index.html` | add | A read-only dialog over the mounted stave. It owns no editor, route, project or saved audio. |
| Rhythm's cards | `src/teach/cards.ts`, `src/exercises/model.ts` | not used | The fruit characters are one-beat cards and the rest (Shh); the syllables add ta-a (2 beats) and ta-a-a-a (4) but have no rest; a pattern never mixes the two sets, and no card shows a barline or a tie. The brief's tune (notes of 1 and 2 beats, a rest, a note held over a barline) cannot be drawn with either set as it stands. Corrected on 21 December: a 3-beat card is not needed, since three beats is a minim tied to a crotchet, as the owner put it; what is missing is a tie between two cards. Stage A of the route in `docs/cohesion.md` draws the tune with the syllables, the fruit cards' Shh for a rest, and a tie between cards. |
| Rhythm's levels | `src/exercises/model.ts` | not used | They generate their own patterns from card ids; the brief asks for the authored phrase, not a new round. |
| Projects and saving | `src/project/` | untouched | No new schema, field, format or migration: `.seesong` and JSON projects open and save as before. |

## What the view shows, hides and cannot show

- **Shown, from the tune:** its bars, metre (2, 3 or 4 beats in a bar), tempo and count-in, and each beat struck, held
  or resting. A note sounds once however long it is held, over a barline too; a rest is silence.
- **Hidden on purpose, and left in the tune:** each pitch and its spelling, the key, Bell colours, Show the pitch, the
  board's sound and its title.
- **Cannot show, said in musical words, the tune untouched:** a bar of other than 2, 3 or 4 beats ("This view shows
  bars of 2, 3 or 4 beats …"); a sound part of the way through a beat ("Bar X, beat Y has a sound part of the way
  through the beat …"); a tune with no notes. The stave cannot write the first two today, so from Notation only the last
  happens, and the stave says "Write a note on the stave first."
- **Nothing invented:** no tempo, metre, count-in or key in place of the tune's own. The steady beat starts as the
  tune's Audio setting has it and is never saved or written back.

## Phase 1 decisions

1. **A view, not a transfer.** A dialog over the mounted stave, so the draft, cursor and undo stay where they are.
   Nothing is copied into Rhythm, and no Rhythm board, draft or round is made.
2. **The whole tune,** since the stave has no selection.
3. **Beats, not cards** (the matrix says why).
4. **Rhythm's own sounds,** so a held beat is heard (the hum) and a rest is silent. Clapping every note, as the first
   version did, made a held beat and a rest sound the same.
5. **One sound at a time.** Stop, the steady-beat switch, Back to the tune, Escape and the browser's Back all stop it.
   Hiding the page (another tab, a locked tablet) or leaving it stops it too and keeps the view open, so a page the
   browser keeps and shows again comes back to the view, and Back still closes it.
6. **The browser's Back closes the view.** Opening it adds a history entry at the same address, carrying no tune data;
   closing it another way takes that entry back. Nothing goes in the address. Two edges remain, found on a local
   production build: after Back has closed the view, Forward returns to its entry without opening it; and after a
   reload with the view open, the page comes back without the view but keeps its entry. Either way the next Back stays
   on the page and changes nothing visible; nothing is lost (a tune written after the reload survived it). A reload
   still loses a tune that was never saved, as it did before: nothing keeps a draft.
7. **A file dropped on the open view is refused,** as anywhere else with no drop target; it is never taken as a board.
8. **Words as well as drawing.** Each beat says Strike, Hold or Rest; a held beat is dashed, a rest is on the darker
   ground, and the beat being heard is ringed. "Strike" is the owner's word to confirm. The words carry the meaning:
   measured against the view, the ring is 7.9:1, but a beat's border is 2.7:1 (a rest's 1.7:1), and a held beat's
   ground is almost a struck beat's (1.1:1). For a reader who cannot yet read the words, a held beat differs from a
   struck one only by its dashes, so a stronger border is the owner's call.

## Constraints for Phases 2 to 7

- **Stable event ids before any editable transfer.** The stave numbers its events by position (`note-N`), so an
  insertion renames every event after it. Phase 1 only reads them. Phase 2's Adapt and Phase 3's pitches carried on
  surviving events need ids that survive edits, added compatibly where they are needed.
- **Adapt keeps lineage; Detach drops it.** Adapt makes an editable copy from a snapshot with its source's id and
  revision, which reopens without the source; Detach makes an independent copy. How a teacher chooses between them, and
  what each is called, is the owner's decision in Phase 2.
- **No write-back.** A view or a copy never changes its source, and nothing propagates between versions on its own.
- **Units at the boundary.** Positions in beats, onsets in fractions of a beat; seconds only when sound is scheduled.
- **Nothing invented.** An unknown duration, metre or tonic is said, not filled with a crotchet, 4/4 or C major; a
  playback choice is never saved as music. What a view hides stays distinct from what it cannot represent, and an
  unsupported case leaves its source untouched.
- **No phrase data, media or private asset ids in an address.**
- **Formats last.** Persistent interchange data is versioned and validated only when a proven route needs it, with
  old-project fixtures and a way back (Phase 7).

Where each part is tested: `test/README.md`, "Notation: Practise the rhythm".
