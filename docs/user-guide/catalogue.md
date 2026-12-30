# Browsing techniques

[← User guide](README.md)

- [Schools, categories and scrolls](#schools-categories-and-scrolls)
- [A technique's page](#a-techniques-page)
- [Playing a segment](#playing-a-segment)
- [Comments](#comments)
- [Watching offline](#watching-offline)

## Schools, categories and scrolls

**Schools** (main menu) lists the nine schools. Click one to go down, step by step:

1. the **school** (ryu), e.g. Gyokko Ryu;
2. its **categories**: Taijutsu (unarmed), Muto Dori (unarmed against a sword), Buki (weapons);
3. under **Buki** only, the **weapon** (Rokushakubo, Hanbo, Yari…);
4. the **scroll or form** (e.g. Jo Ryaku no Maki, Sanshin no Kata, Shoden Gata): the school's own
   grouping, levels included;
5. the **techniques** of that scroll.

![The schools](images/schools.png)

Each card shows the kanji and the romaji. The breadcrumb under the search box (_Schools ›
Gyokko Ryu › Taijutsu › …_) takes you back up at any step.

<p>
<img src="images/school.png" alt="A school's categories" width="420">
<img src="images/weapons.png" alt="The weapons of the Kukishinden Ryu" width="420">
</p>

![The techniques of a scroll](images/section.png)

A translucent **?** on a card marks an entry **proposed** by a member and not yet checked by an
administrator (see [Proposed entries](administration.md#proposed-entries)).

## A technique's page

![A technique page](images/technique.png)

From top to bottom:

- the technique's **name** (kanji and romaji) and its **meaning** or description;
- **In the books**: the passages of the books annotated for this technique, with the book's
  reference, the page and who wrote the note. Book managers also get **Open in the book**,
  which opens the book at that passage (see [Books](books.md));
- **Videos**: every segment that shows the technique, with its duration and its tags (place,
  event, year…). Click a picture to play it;
- **Comments** from the members.

Video managers also see a small link icon at the bottom left of each picture: it opens the whole
video on the [Videos page](videos.md), on that segment.

## Playing a segment

![The player](images/player.png)

The player opens over the page and plays only the segment. Under the video:

- **Previous frame**, **Play/Pause**, **Next frame**: step through the movement one frame at a
  time (the keyboard's ← and → do the same, Space plays or pauses);
- the speeds **1×, 0.5×, 0.25×, 0.125×**: slow motion, to see the details.

Close it with **×** or the Escape key. Only one segment downloads at a time: if another one is
still downloading (for instance a saved one, see below), the player says so; try again a moment
later.

## Comments

Everyone can comment on a technique: **Add a comment**, write, choose the language of the comment
and **Save**. Comments are shown with the author's name, the date and a flag for their language.
You can **Edit** or **Delete** your own comments; administrators can moderate everyone's.

![Writing a comment](images/comment-form.png)

## Watching offline

On a device where the app can work offline (installed app, or a browser with a service
worker), cards and segment pictures carry a small button to **save their videos on the device**:

| Button | Means                                        | Click                                                                                   |
| ------ | -------------------------------------------- | --------------------------------------------------------------------------------------- |
| cloud  | at least one video of this card is not saved | **Download for offline use**: every segment under it (a confirmation is asked above 20) |
| ring   | downloading                                  | stop the downloads                                                                      |
| phone  | everything under it is saved                 | **Remove from this device**                                                             |

![Koku saved on the device, other techniques not yet](images/offline.png)

Saved segments play without a connection, at the same place in the app. They take space on the
device: remove them when you no longer need them. Logging out removes everything saved.
