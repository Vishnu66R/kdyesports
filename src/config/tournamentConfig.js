export const PAYMENT_CONFIG = {
  gpayNumber: '+91 86064 44255',        // Replace with real GPay number
  gpayRawDigits: '918606444255',        // Digits only for copy/UPI links
  gpayAccountName: 'Vishnu R',    // Exact banking name shown on GPay
  gpayQrImage: '/images/gpay-qr.png',   // Place cropped QR image here
  adminWhatsappNumber: '+91 62820 45466', // Replace with real WhatsApp number
  adminWhatsappRaw: '916282045466',      // Digits only for copy/UPI links
  whatsappGroupLink: '',                // Optional: paste invite link (used in /admin pre-filled DM)
};

export const POSTER_ASPECT_CLASS = 'aspect-[1122/1402]';
export const POSTER_WIDTH = 1122;
export const POSTER_HEIGHT = 1402;

const WINTERCLASH_POSTERS = [
  {
    id: 'poster-champions',
    title: 'Champions Poster',
    image_url: '/winterclash/champions-poster.jpeg',
    is_poster: true,
  },
  {
    id: 'poster-runnerup',
    title: 'Runner-Up Poster',
    image_url: '/winterclash/runnerup-poster.jpeg',
    is_poster: true,
  },
  {
    id: 'poster-brackets',
    title: 'Brackets',
    image_url: '/winterclash/brackets.jpeg',
    is_poster: true,
  },
  {
    id: 'poster-slot-list',
    title: 'Slot List',
    image_url: '/winterclash/slot-list.jpeg',
    is_poster: true,
  },
];

export const TOURNAMENT_RESULT_POSTERS = {
  'bgmi-winter-clash-2026': WINTERCLASH_POSTERS,
};

export function getTournamentResultPosters(slug) {
  if (!slug) return [];
  if (TOURNAMENT_RESULT_POSTERS[slug]) {
    return TOURNAMENT_RESULT_POSTERS[slug];
  }
  if (slug.includes('winter-clash') || slug.includes('winterclash')) {
    return WINTERCLASH_POSTERS;
  }
  return [];
}
