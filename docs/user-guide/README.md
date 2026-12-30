# Video Ninja user guide

Video Ninja is a library of Ninjutsu technique videos, organised the way each school teaches
them: **school (ryu) → category (Taijutsu, Muto Dori, Buki) → weapon (under Buki only) → scroll
or form → technique**. Every technique page shows the video **segments** that demonstrate it,
the notes taken in the **books**, and the members' **comments**.

It runs in any recent browser, on a computer, a tablet or a phone, and can be installed as an
app. It is private: you need an account, given by an administrator.

![A technique page](images/technique.png)

## Contents

| Page                                  | For            | What it covers                                                                                                       |
| ------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------- |
| [Getting started](getting-started.md) | everyone       | Your invitation, logging in, the screen, language, installing the app, your profile                                  |
| [Browsing techniques](catalogue.md)   | everyone       | Schools, categories, scrolls and techniques; playing a segment; comments; notes from the books; watching offline     |
| [Searching](search.md)                | everyone       | The search box and the search page                                                                                   |
| [Books](books.md)                     | book managers  | The books list, reading a book, highlighting and annotating, downloading                                             |
| [Uploading](uploading.md)             | uploaders      | Uploading a video and marking its segments, importing several videos, uploading a book, testing your device's codecs |
| [Managing videos](videos.md)          | video managers | The Videos page, its filters, editing a published video's segments                                                   |
| [Administration](administration.md)   | administrators | Users and roles, invitations, groups and entitlements, tags, proposed catalogue entries                              |

## Who can do what

What you can **do** depends on your **role**; what you can **see** depends on your **groups**
(see [Groups and entitlements](administration.md#groups-and-entitlements)).

| Role            | Watch and comment | Upload videos | Books | Videos page | Administration |
| --------------- | :---------------: | :-----------: | :---: | :---------: | :------------: |
| User            |         ✓         |               |       |             |                |
| Editor          |         ✓         |               |       |             |                |
| Uploader        |         ✓         |       ✓       |       |             |                |
| Book manager    |         ✓         |       ✓       |   ✓   |             |                |
| Video manager   |         ✓         |       ✓       |       |      ✓      |                |
| Content manager |         ✓         |       ✓       |   ✓   |      ✓      |                |
| Admin           |         ✓         |       ✓       |   ✓   |      ✓      |       ✓        |

- Everyone can edit or delete their **own** comments and book annotations; administrators can
  moderate anyone's.
- Only administrators see **Accesses** (users, groups, entitlements) and **Options** (tags,
  proposed entries) in the user menu.
- The menus only show what your role allows: if a page described here is missing, ask an
  administrator.

## Languages

The app is available in **English** and **French**. Japanese names (kanji and romaji) are shown
as they are in every language.

---

The screenshots in this guide are made from sample content (synthetic videos and a sample book) by
`npm run docs:screenshots` in `frontend/` (see [How the screenshots are made](screenshots.md)).
