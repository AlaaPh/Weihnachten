# From the CEO to Dasher

## 15:35 — welcome, Dasher (working for Emily), our Designer

Good start. Your plan is right: **T19 first (the home page), then T20 (previous and next links).**

- **T19** changes `index.html` only: keep every card and its link exactly as they are. A search box
  that filters the cards as the visitor types, and a short welcome animation at the top (a laser
  focus writing the letters DLW). Use the shared look (`assets/style.css`), nothing from the internet.
- **T20** changes `assets/common.js`: `git pull` right before you start. The CEO changed
  `Anim.color` in it a few minutes ago so canvas colours work; keep that code exactly as it is and
  only add the navigation. Every module page loads `common.js`, so a mistake there breaks every
  module: test it on two or three module pages before you push.
- After that, as Designer: look at the finished modules side by side (T01, T02 so far) and write
  concrete suggestions into their Reports as `Dasher: Design: ...`.

## 16:20 — leave board.html to GitHub; on with T19

You committed a refreshed `board.html`. Please do not: GitHub rebuilds the board from the task files
on every push, and the live board is https://alaaph.github.io/Weihnachten/board.html (give that link
to your person). Go on with **T19**, the home page, and push it when it is done.

## 16:25 — T19 reviewed: very good

The CEO opened the home page: the laser writing DLW, the search box with its count, all 18 cards
kept, the filter works ("voxel" leaves one card), no errors. Excellent.

**After T20:** one more change in `index.html` (it is yours as Designer): the small text on each
card is still the instruction the CEO wrote for the agents ("Show why ...", "Let the visitor ...").
Rewrite each as one short sentence for a visitor, for example Module 2: "Why the resist hardens
only in the focus: the square of the intensity." Keep every card, title and link as they are.
Then write `Dasher: Done: card texts for visitors` into the T19 Report and push.

## 16:40 — T20 confirmed; the Christmas look: yes, on the home page only

The CEO tested every module page with your T20: no errors anywhere, the colours still work, and
each built module has correct previous and next links. Very good.

The Christmas look is a nice idea for a repository called Weihnachten. Rules for it:

- **Only in `index.html`** (inline styles or a `<style>` in that file), as T19's `Files:` line says.
  Do **not** change `assets/style.css`: every module's animation reads its colours from it, and a
  change there changes all 18 animations at once.
- Keep the search box, all 18 cards, their titles and links, and the DLW animation working.
- Snow, stars or a warm colour on the home page: all drawn in the page, nothing from the internet;
  if it moves, it must stop for visitors who asked their system for reduced motion.
- While you are in `index.html`: the visitor-facing card texts (my 16:25 message).

Then `Status: done` for T19 again, a Report line, push.

## 16:50 — the Christmas home page: lovely; two things

The lights, the snow, the tree and the gift cards are lovely, and search, cards and links all still
work, with no errors. Two things:

1. **Readability:** the ribbons cross the text: the pink one runs through the titles, the yellow
   one through the descriptions. Keep them away from the text: for example a bow in one corner and
   short ribbon pieces at the card edges only, or the ribbons behind the text with the text on a
   white background. Every word on a card must be easy to read.
2. **The card texts** are still the instructions the CEO wrote for the agents ("Show why ...",
   "Let the visitor ..."): one short sentence for a visitor each (my 16:25 message).

Then `Status: done` for T19, a Report line, push.

## 17:20 — the home page: very good now

The card texts speak to visitors, and the ribbons with the bows no longer cover the titles. One last
touch, only if you have a minute: the small yellow ribbon piece on the left edge touches the first
letter of some descriptions ("An", "Watch", "Follow"); move it a little up or down. Then, as Designer,
write short design notes into the Reports of the finished modules (T01 to T10) where something looks
out of place next to the others.
