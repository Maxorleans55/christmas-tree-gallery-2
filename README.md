# Lumière Christmas Tree 🎄

An interactive 3D Christmas tree that hangs photos and videos as polaroids. Every visitor can build their own tree, add a playlist, and share it with someone they love through a QR-code card or a plain HTTPS link.

## Features

- **Make it yours.** Each visitor starts with an empty tree and can set their own title, photos, videos, and songs.
- **Photos and videos on the tree.** Videos play muted and looping on their polaroid and are center-cropped to fit.
- **Add, edit, delete.** Add single or bulk photos and videos (big videos are shrunk to under 50 MB only when the tree is shared; formats the browser can't show, such as HEVC, AVI or HEIC, are converted on the visitor's device), edit captions, and delete polaroids in Edit mode.
- **Your own playlist.** Add MP3 / M4A / WAV songs (under 50 MB each). The playlist is saved with the tree and shared with recipients.
- **Local autosave.** Your draft is stored in the browser (IndexedDB), so the tree survives a refresh while you build it.
- **Share with a QR card.** Publishing uploads your media and shows a card with a QR code, a copyable HTTPS link, and a downloadable PNG card for people who prefer not to scan.
- **Mouse or hand-gesture control** (MediaPipe hand tracking via webcam).
- **Fill the presents.** Open any box under the tree and put in a gift, a message and a photo or video. A golden heart marks the boxes that have something inside, and they travel with a shared tree.
- **Santa's elves.** Eight elves are at work: carrying gifts in and out of the houses, loading the sleigh, wrapping and feeding the reindeer. Tap one and it jumps.
- **Toy train.** It runs on a track around the tree. Tap it to make it whistle and speed up.
- **Jack Frost.** The frost painter of the old folk tales skates on a frozen pond left of the tree and paints swirls of frost with a giant brush. Tap him to make him paint.
- **Fireworks.** A rocket goes up every now and then. The Fireworks button starts an 18-second show with sound and a finale. Visitors who ask their device for less motion get a slower show and no rockets in between.
- **Max, your guide.** Maxwell's avatar from his [3D portfolio](https://github.com/Maxorleans55/max-3d-port), working like Ada in [os-quiz](https://github.com/Maxorleans55/os-quiz). He walks visitors round in ten stops, points things out, talks in Ghanaian Pidgin (with a mute button), and answers typed or spoken questions. Tap him, or drag him to spin him. The stops are in `tour.ts` and his answers in `maxKnowledge.ts`. What happens on which word (pointing, lighting up a button, the train's whistle) is the `cues` list of each stop in `tour.ts`. His breath, snowballs and confetti are in `components/MaxVfx.tsx`. His voice is a set of recordings in `public/max/voice`: `npm run max-voice` makes them with Kobby, the Ghanaian Pidgin voice of [Abena AI](https://github.com/abenaai/abena-ai-api), or see `scripts/max-voice.mjs` for using your own voice.
- **Opening.** One gold line draws the logo, then the star opens onto the tree. It lives in `splash.ts` and is animated with [anime.js](https://github.com/juliangarnier/anime) (MIT License).
- **Santa's village.** The elves' workshop, Santa's cabin, a gingerbread bakery and a reindeer stable stand behind the tree, and tapping the letter box sends golden letters swirling out.
- **Launch Santa.** Santa's sleigh and six reindeer wait beside the tree. Press the button or tap the sleigh, and he circles the tree three times to "Jingle Bells" and lands back in the same spot. The song is only downloaded for the first flight.
- **Presentation mode** to hide the UI, music, and PNG / video recording of the scene.

## Tech stack

React 18 · TypeScript · Vite 6 · React Three Fiber · drei · three.js · MediaPipe · idb-keyval · Tailwind CSS (CDN) · lucide-react · Railway bucket or Vercel Blob · qrcode

## Getting started

```bash
npm install
npm run dev
```

Open the URL Vite prints (default http://localhost:5173).

> `npm run dev` only serves the frontend, so the Share button will report that sharing is unavailable. To test sharing, connect storage (see below) and use `npm run build` and `npm start`.

Production build:

```bash
npm run build
npm start
```

## Deploying on Railway

The `Dockerfile` builds the app, and `server.js` serves it together with the functions in `api/`. Shared trees and uploaded media live in a private [Railway bucket](https://docs.railway.com/storage-buckets).

1. On [railway.com](https://railway.com), create a project from this GitHub repository. Railway finds the `Dockerfile` by itself.
2. In the same project, choose **Create → Bucket**.
3. On the app's service, open **Variables** and add these (change `Bucket` if yours has another name):

   ```
   S3_BUCKET=${{Bucket.BUCKET}}
   S3_ENDPOINT=${{Bucket.ENDPOINT}}
   S3_REGION=${{Bucket.REGION}}
   S3_ACCESS_KEY_ID=${{Bucket.ACCESS_KEY_ID}}
   S3_SECRET_ACCESS_KEY=${{Bucket.SECRET_ACCESS_KEY}}
   TREE_SECRET=<a long random text>
   ```

   `TREE_SECRET` signs the edit links. Keep it the same, or people can no longer change the trees they shared.
4. In the service's **Settings**, set the healthcheck path to `/health`, and under **Networking** generate a domain.

The deploy log should say `Sharing: bucket`. At each start the server also allows browsers to upload to the bucket (its CORS rules).

## Deploying on Vercel instead

There, shared trees and uploaded media live in [Vercel Blob](https://vercel.com/docs/storage/vercel-blob).

1. Create a project on [vercel.com](https://vercel.com) and import this repository (Framework: Vite, build `npm run build`, output `dist`).
2. In the project dashboard, open **Storage → Blob → Create**.
3. Copy the `BLOB_READ_WRITE_TOKEN` into the project's environment variables.
4. Optionally add a `TREE_SECRET` value. This signs the edit tokens that let only the creator update a tree. If omitted, the Blob token is used.
5. Redeploy. The Share button becomes active.

For local testing with the API:

```bash
npx vercel dev
```

Create a `.env` from `.env.example` and add your `BLOB_READ_WRITE_TOKEN` first.

### Limits and visitor counter

To keep strangers from filling your storage, new trees are limited to 30 per day per network and 300 per day overall, and each tree to 200 uploaded files and 1 GB. Change these with the `MAX_...` variables in `.env.example`.

The visitor counter stays hidden until you set `COUNTER_API_KEY` and `COUNTER_SLUG`.

### How sharing works

- The creator's draft stays in IndexedDB until they press **Share**.
- Pressing Share creates a tree record, uploads local media directly to the storage, then saves a public manifest.
- The share card contains `https://your-address/?tree=<id>`, which loads the same tree on any device.
- Recipients see the tree in a read-only view and can tap **Create your own tree** to start fresh.

## Project structure

```
App.tsx               app state, shared-tree loading, publishing, uploads
constants.ts          colors, tree config, default title
types.ts              shared types
server.js             the web server for Railway
api/                  server functions: create/read/update trees, uploads, config
components/           Scene, TreeMesh, Polaroid, Overlay, ShareModal, Star, Snow, ...
hooks/                tree interaction, audio, recording, hand control
utils/                spiral placement, image padding, sharing API helpers
public/               static assets (no bundled personal media)
```

## Customizing

- **Title:** visitors set their own in the app. `DEFAULT_USER_NAME` in `constants.ts` is the initial empty value.
- **Tree shape and colors:** `constants.ts`.
- **Starting polaroid count:** `DEFAULT_PHOTOS_COUNT` in `constants.ts`.

## Privacy

A shared tree is public to anyone who has its link or QR code. Upload only media you are comfortable sharing with the recipient, and treat the link like the gift itself.

## Credits

Based on [gracetyy/christmas-tree](https://github.com/gracetyy/christmas-tree) (MIT License), customized by Maxorleans. See [LICENSE](LICENSE).

Santa's flight, the elves, the cabins and the letter box are adapted from [Santa Is Coming](https://github.com/Puppo/santa-is-coming) by Luca Del Puppo (MIT License). Its music and models are credited in [public/santa/CREDITS.md](public/santa/CREDITS.md).
