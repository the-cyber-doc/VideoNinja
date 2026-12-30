# Administration

[← User guide](README.md)

For **administrators**: **Accesses** and **Options** in the user menu. Every administration
feature works from anywhere, on a computer or a phone.

- [Accesses](#accesses)
  - [Inviting a user](#inviting-a-user)
  - [Users](#users)
  - [Groups and entitlements](#groups-and-entitlements)
- [Options](#options)
  - [Tags](#tags)
  - [Proposed entries](#proposed-entries)

## Accesses

![The Accesses page](images/accesses.png)

### Inviting a user

Under **New user**, type a **username** (it cannot be changed later), choose a **role** and
press **Create**. The page shows an **invitation link**, valid for one week: copy it and send it
to the person. They choose their password and set up their authenticator with it (see
[Your invitation](getting-started.md#your-invitation)).

![An invitation link](images/accesses-invitation.png)

The new user is listed at once, without a tick until registered. Copy the link again later with
the **Copy invite link** button of their row. Put them in a **group** too, otherwise they see
the catalogue but no video or book (see [Groups and entitlements](#groups-and-entitlements)).

### Users

Each row shows the username, the display name, the **role**, the **groups** and these actions:

| Button             | Action                                                                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Copy invite link   | (invitation pending) copy the invitation link again                                                                                     |
| Reset account      | removes the password and the authenticator and logs the user out; they get a new invitation link (lost password, lost phone)            |
| Deactivate account | removes the password, the authenticator and any invitation and logs the user out; **Reactivate (new invitation link)** brings them back |
| Delete user        | for good; their comments, segments, videos, books and notes are kept, shown as written by a deleted user                                |

The first column shows the status (point at it for its name): a tick = registered, nothing =
invitation pending, a cross = invitation expired, a crossed-out person = deactivated.

- **Role**: choose another one in the list; it applies at the user's next action, no need to
  log in again. See [Who can do what](README.md#who-can-do-what).
- **Groups**: click the list to tick or untick groups; the change is saved when the list closes.

![Choosing a user's groups](images/accesses-groups.png)

You cannot change your own role, nor deactivate or delete yourself: another administrator must.

### Groups and entitlements

Roles say what users may **do**; groups say what they may **see**.

Every video and book has a **copyright** (No copyright, Kanninkan, Kacem Zoughari, Standard;
the (i) next to the field explains each). An **entitlement** gives access to one copyright, a
**download** entitlement allows downloading its books. A group gives entitlements; a user holds
those of all their groups, and sees a video or a book only when they hold every entitlement it
needs. **Nobody bypasses this, administrators included**: put yourself in a group too.

- **Groups**: add a group by name, or remove one (its members leave it). The number of members
  is shown. Three groups come with the app: **senpai** (everything), **kohai** and **guest**
  (Kanninkan and no copyright).
- **Entitlements**: one row per group, one column per entitlement. Tick, then **Save**
  (**Cancel** forgets the changes). Users' access is updated in the background, within moments.

Without the right entitlements, videos and books simply do not exist for the user: the
catalogue's structure (schools, techniques), the comments and their own uploads stay visible.

## Options

![The Options page](images/options.png)

### Tags

**Tags** describe videos, segments and books: where, when, at which event… Each tag shows its
name, its ID, what value it takes, and how many times it is used. Click a tag to edit it;
**New tag** creates one.

![Editing a tag](images/options-tag.png)

- **ID**: lowercase letters, digits and _; changing it renames the tag everywhere.
- **Name** in every language.
- **Value**: what the tag takes:
  - **One of a list**: values with an ID and a name in every language (**Add a value**);
  - **Text matching a regular expression** (e.g. a year: `[12][0-9]{3}`), with a test field, an
    optional hint, a numeric keyboard and minimum / maximum;
  - **Free text**;
  - **No value**: the tag alone (e.g. "slow motion").
- **Save**, or **Delete the tag**.

A tag or a list value still in use cannot be deleted, and a new rule that stored values would
break is refused (the count is shown): change those values first.

### Proposed entries

When a member does not find a school, category, weapon, scroll or technique while annotating a
video or a book, they choose **Other…** and type its name. It is added at once to the catalogue
(shown with a translucent **?**) and listed here, to be checked.

![A proposed technique](images/options-proposal.png)

For each entry:

- correct its **name in the ID**, **romaji**, **kanji**, where it belongs (its scroll, its
  category…) and its **meaning** in every language, then **Save**;
- **Validate**: it becomes an ordinary entry (its parents must be validated first);
- **Merge into** an existing entry when it is a duplicate: what uses it (segments, notes,
  comments) and what is under it move there, then it is deleted;
- **Delete**: only while unused and with nothing under it.
