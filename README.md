# Promo Desk

Finds 20–60 s promo clips in timestamped microdrama screenplays: a hook in the first 3 s, a cliffhanger ending, understandable with no backstory. Everything runs in the browser.

> **The interactive README is [`guide.html`](guide.html).** GitHub can't run JavaScript, so this file stays short. Open the guide for live demos (parse → cut → score → select, a hook playground, a deploy checklist).

## Run it
```
cd promo-desk
python3 -m http.server 8000     # then open http://localhost:8000
```
Or deploy the folder to any static host (Vercel: framework *Other*, no build command; Netlify Drop; GitHub Pages). No server, no dependencies.

## Files
| | |
|---|---|
| `index.html`, `js/app.js` | the Desk: ranked picks, episode timeline, review & eval, export |
| `js/engine.js` | parser + candidate generation + scoring + selection (pure functions) |
| `js/llm.js` | optional LLM re-scoring (Anthropic / OpenAI-compatible / Gemini, key pasted in the page) |
| `guide.html`, `js/guide.js`, `js/demo.js` | interactive README, with an invented demo show |
| `eval/eval.py` | recall/precision against your own gold picks |
| `tests/parity.js` | engine output for a folder of episodes, to diff against the Python CLI |

## Fonts and screen sizes
Fonts are two variables at the top of `css/style.css` (`--font` for text, `--mono` for timestamps and transcripts). The layout adapts to phones, tablets and desktops: on small screens the settings panel opens from a **Settings** button and the timeline scrolls sideways.

## How it works
1. **Parse** each block (`**LABEL (tone):**` + `Start | End` + text) into timed events.
2. **Cut** candidate windows that start/end on shot boundaries, last 20–60 s, never split a line of dialogue, and hold ≥4 lines.
3. **Score** hook (first 3.5 s), cliffhanger (last 6 s, plus whether the *next* episode's continuity note confirms it), standalone sense and pacing. Every adjustment is recorded so the UI can show why.
4. **Select** the best non-overlapping picks per episode; optionally let an LLM re-score the shortlist.

## Honest limits
Rules measure intensity, not meaning, so loud openings and open-ended last lines can be fooled. Only one contiguous window per promo (no multi-segment stitching). See the *Where it fails* section of the guide.

## Confidentiality
The Kuku episode files are never bundled and `.gitignore` excludes them. Parsing and scoring happen locally. Turning on LLM re-scoring sends clip transcripts to the provider you choose.

## Verification
The JS engine reproduces the Python pipeline's picks and scores exactly on the 18 episodes available while building (`node tests/parity.js <folder>`).
