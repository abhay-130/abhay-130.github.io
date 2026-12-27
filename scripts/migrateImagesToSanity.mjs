import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@sanity/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const OUTPUT_MAP_PATH = path.join(__dirname, 'sanity-image-map.json');

/**
 * Lightweight zero-dependency .env loader (never overwrites existing process.env vars).
 */
function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const projectId = process.env.SANITY_PROJECT_ID || process.env.VITE_SANITY_PROJECT_ID || 'drfekthb';
const dataset = process.env.SANITY_DATASET || process.env.VITE_SANITY_DATASET || 'production';
const token = process.env.SANITY_API_TOKEN;

if (!token) {
  console.error(
    'Missing SANITY_API_TOKEN in environment or .env.\n' +
      'Add SANITY_API_TOKEN=<your_editor_token> to .env and re-run:\n' +
      '  node scripts/migrateImagesToSanity.mjs'
  );
  process.exit(1);
}

const client = createClient({
  projectId,
  dataset,
  apiVersion: '2026-01-01',
  token,
  useCdn: false,
});

// Below-the-fold local raster images to migrate to Sanity CDN.
// NOTE: /landing-page-images/abhay-profile.JPG (LCP Hero portrait) and
//       tiny .svg icons in Softwares.tsx are intentionally kept local.
const IMAGES_TO_MIGRATE = [
  // Projects (landing page cards)
  '/landing-page-images/architecture.jpg',
  '/landing-page-images/design.JPG',
  '/landing-page-images/code.JPG',
  '/landing-page-images/career.jpeg',
  '/landing-page-images/social.jpg',

  // Social Life (landing page carousel)
  '/landing-page-images/photo1.JPG',
  '/landing-page-images/photo2.JPG',
  '/landing-page-images/photo3.JPG',
  '/landing-page-images/photo4.JPG',

  // Social Life Page (hero carousel)
  '/social-life-page-images/image1.JPG',
  '/social-life-page-images/image2.JPG',
  '/social-life-page-images/image3.JPG',
  '/social-life-page-images/image4.JPG',
  '/social-life-page-images/image5.JPG',

  // Curtain Call section
  '/landing-page-images/conclusion-image.jpg',

  // Static fallback Blog images
  '/blog-images/landingpage-blogs-images/IMG_9832.jpg',
  '/blog-images/landingpage-blogs-images/IMG_9988.jpeg',
  '/blog-images/landingpage-blogs-images/muhchodi.jpg',
  '/blog-images/landingpage-blogs-images/mud-house.jpg',
];

async function migrate() {
  let existingMap = {};
  if (fs.existsSync(OUTPUT_MAP_PATH)) {
    try {
      existingMap = JSON.parse(fs.readFileSync(OUTPUT_MAP_PATH, 'utf8'));
    } catch {
      existingMap = {};
    }
  }

  const nextMap = { ...existingMap };
  let uploadedCount = 0;

  console.log(`Uploading images to Sanity (${projectId}/${dataset})...\n`);

  for (const publicRelPath of IMAGES_TO_MIGRATE) {
    if (nextMap[publicRelPath]?.url) {
      console.log(`[skip] already mapped: ${publicRelPath}`);
      continue;
    }

    const absPath = path.join(PUBLIC_DIR, publicRelPath.replace(/^\//, ''));
    if (!fs.existsSync(absPath)) {
      console.warn(`[warn] file not found, skipping: ${absPath}`);
      continue;
    }

    const filename = path.basename(absPath);
    const stream = fs.createReadStream(absPath);
    const asset = await client.assets.upload('image', stream, { filename });

    nextMap[publicRelPath] = {
      _id: asset._id,
      url: asset.url,
      filename,
    };

    uploadedCount += 1;
    console.log(`[ok] ${publicRelPath} -> ${asset.url}`);
  }

  fs.writeFileSync(OUTPUT_MAP_PATH, JSON.stringify(nextMap, null, 2) + '\n', 'utf8');
  console.log(`\nDone! Uploaded ${uploadedCount} image(s). Mapping saved to scripts/sanity-image-map.json.`);
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
