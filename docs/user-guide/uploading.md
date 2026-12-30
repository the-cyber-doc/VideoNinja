# Uploading

[← User guide](README.md)

For **uploaders**, **video**, **book** and **content managers** and **administrators** (menu
**Upload**). The page needs a connection.

- [Uploading a video](#uploading-a-video)
- [Marking the segments](#marking-the-segments)
- [Video details](#video-details)
- [Sending](#sending)
- [Importing several videos](#importing-several-videos)
- [My uploads](#my-uploads)
- [Uploading a book](#uploading-a-book)
- [Testing your device's codecs](#testing-your-devices-codecs)

![The upload page](images/upload.png)

## Uploading a video

Choose the video under **Video file**. It is opened **on your device**: nothing is sent until
you press **Proceed**. The app first checks that it is not already on the server, then shows it
with a **film strip** under it.

Accepted: MP4/MOV/M4V/3GP, MKV/WebM, AVI, MTS/M2TS/TS, MPG/VOB, DV, WMV, up to 20 GB.
Your work is saved on the device as you go: if you leave, choose the same file again later and
it resumes where you stopped (**Unfinished uploads on this device**).

![A video opened on the upload page, one segment marked](images/upload-editor.png)

## Marking the segments

A **segment** is the part of the video that shows one technique. Mark each one on the film strip:

- **with a mouse**: drag across the strip from the beginning to the end of the technique;
- **anywhere**: move the playhead (click or tap the strip, or play), press **Begin here (I)**,
  move on, press **End here (O)**;
- drag a segment's **edges** to adjust it; point at the strip to see that frame.

Keys: Space play/pause, ← → one frame, I begin, O end.

Each segment gets a card under **Segments**, numbered like on the strip. Fill in:

- **School**, **Category**, (**Weapon** under Buki), **Scroll or form**, **Technique**: where it
  belongs in the catalogue. Single choices are filled in for you. If something is missing,
  choose **Other…** and type its name (kanji optional): it becomes a
  [proposed entry](administration.md#proposed-entries);
- **Performer**: who performs it; **Add a performer…** adds a new name;
- **Tags** of the segment (it starts with a copy of the video's tags).

A new segment starts with the previous one's school, scroll and performer. Remove a segment with
the × of its card. Fields marked with a red * are mandatory.

## Video details

- **Copyright** (mandatory): who owns the content. The (i) button explains each choice. If you
  choose one that your own groups do not let you see, the app warns you: you will not see the
  video once published.
- **Tags of the video**: place, event, year, country, source… (**Add a tag**, choose the value,
  **Add**).
- **URL** (optional): where the video comes from (YouTube, Vimeo…).
- **Segments of this video**: if you do not mark segments now, choose **Define segments later**
  (a video manager will do it on the [Videos page](videos.md)) or **This video does not contain
  any technique segment**.

## Sending

Tick **All the segments have been created** when nothing is left to mark, then **Proceed**. The
original is uploaded (the upload resumes after a lost connection), then queued: the server
encodes one video at a time, and publishes it with its segments when done. You can leave the page
once it says **Uploaded**.

**Proceed** stays disabled while something is missing; the reason is written above it.

## Importing several videos

**Import several videos** uploads many videos at once, without segments (they are added later on
the [Videos page](videos.md)): add the files (in one or several picks), choose one
**Copyright** and the **Tags of every video**, then **Process**. Videos go one after another;
one that fails is marked and the others go on; **Process** again retries it. **Stop** stops after the current step.

![Importing several videos](images/mass-import.png)

## My uploads

Your videos and their state: **Waiting to be encoded** (with the position in the queue),
**Encoding** (with a percentage), **Published**, or **Failed** (with the reason). A failed upload
can be retried (**Retry**) or deleted (**Delete**).

## Uploading a book

For book managers, content managers and administrators, at the bottom of the upload page.
Choose a PDF (up to 1 GB): it is read on your device first; its first page becomes the
thumbnail and its metadata fill the form.

![Uploading a book](images/upload-book.png)

- **Copyright** (mandatory), as for videos;
- **Reference**: type of work (book, chapter, article, thesis, manuscript), authors, editors and
  translators (family and given name, or **As written** for an organisation, a single name or a
  Japanese name), title (mandatory), original title in kanji, edition, publisher, date, ISBN,
  language… The **Bibliography entry** below shows the result as you type;
- **Tags of the book**.

**Upload** sends it; it is checked and published within seconds. Its text is sent too, so that
its contents can be [searched](search.md).

## Testing your device's codecs

**Test local codecs** (top right of the upload page) checks which video formats this device and
browser can play, decode and encode. Nothing is sent: when someone asks you for the results,
copy them and send them.

![Testing the device's codecs](images/codecs.png)
