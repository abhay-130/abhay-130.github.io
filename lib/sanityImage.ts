import { createImageUrlBuilder, type SanityImageSource } from '@sanity/image-url';
import { sanityClient } from '../components/data/sanityClient';
import imageMapJson from '../scripts/sanity-image-map.json';

interface MappedAsset {
  _id: string;
  url: string;
  filename?: string;
}

const sanityImageMap = imageMapJson as Record<string, MappedAsset>;

const builder = createImageUrlBuilder(sanityClient);

/**
 * Generates an optimized Sanity CDN URL with width, auto format (WebP/AVIF),
 * and quality=80. Gracefully handles:
 *   - Sanity image objects ({ asset: { _ref } })
 *   - Direct Sanity CDN URL strings (from GROQ asset->url projections)
 *   - Local static paths mapped in scripts/sanity-image-map.json (falls back
 *     cleanly to the local path until migration is run)
 *   - Missing/null/undefined sources (returns '')
 */
export function urlForImage(
  source: SanityImageSource | string | null | undefined,
  width = 800
): string {
  if (!source) return '';

  try {
    if (typeof source === 'string') {
      const mapped = sanityImageMap[source];
      const resolvedUrl = mapped?.url || source;

      if (resolvedUrl.startsWith('https://cdn.sanity.io/images/')) {
        const url = new URL(resolvedUrl);
        url.searchParams.set('w', String(width));
        url.searchParams.set('auto', 'format');
        url.searchParams.set('q', '80');
        return url.toString();
      }

      return resolvedUrl;
    }

    return builder.image(source).width(width).auto('format').quality(80).url();
  } catch {
    return typeof source === 'string' ? source : '';
  }
}
