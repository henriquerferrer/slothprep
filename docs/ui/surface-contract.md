# Surface contract

What holds on every screen of slothprep.

- **Aesthetic:** a quiet rehearsal room. Misted green paper, deep forest ink, one
  typeface drawn for legibility, and one memorable device: the time ruler.
- **Exemplar:** `/stories` (`apps/web/src/routes/stories/index.tsx`).
- **Type:** Atkinson Hyperlegible Next for everything, its Mono for code only.
- **Colour has meaning:** canopy is an action or the current place, amber is due
  or running out, clay is a gap or a claim to avoid, lichen is done. Tokens are in
  `apps/web/src/styles.css`; no raw colour values in components.
- **Time is always a `TimeRuler`:** answers, stories, drill levels, slides and
  design steps use the same scale with a flag at the limit.
- **Shell:** `AppShell` with a side list on desktop and tabs along the bottom on a
  phone. Every page starts with `PageHeader`; parts are `Section`s. Content sits
  on the page between rules, not in cards.
- **Controls:** at least 44px tall. A `Button` acts, a link goes somewhere.
- **Navigation:** pages, not overlays. Saving returns to the page that was edited.
- **Rooms:** a page that is worked in, such as a drill, marks itself `data-wide` and
  uses the full width: what to do on the left, the work on the right.
- **States:** an empty list says what to do next (`Empty`); a failure says what
  happened and how to fix it (`ErrorNote`).
- **Words:** plain, sentence case, no symbols standing in for words.
