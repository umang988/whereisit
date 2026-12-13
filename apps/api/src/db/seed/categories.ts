export interface SeedCategory {
  slug: string;
  name: string;
  synonyms: string[];
}

/**
 * Starting categories for things newcomers ask about. Order is display order.
 * Synonyms include Hindi/Hinglish words people actually type.
 */
export const CATEGORIES: SeedCategory[] = [
  {
    slug: 'home-repairs',
    name: 'Home repairs',
    synonyms: ['plumber', 'electrician', 'carpenter', 'painter', 'mistri', 'leak', 'wiring'],
  },
  {
    slug: 'appliance-repair',
    name: 'Appliance repair',
    synonyms: [
      'ac repair',
      'ac service',
      'fridge',
      'washing machine',
      'geyser',
      'ro service',
      'water purifier',
    ],
  },
  {
    slug: 'cleaning-domestic-help',
    name: 'Cleaning and domestic help',
    synonyms: ['maid', 'bai', 'cook', 'house help', 'deep cleaning', 'pest control'],
  },
  {
    slug: 'tiffin-home-food',
    name: 'Tiffin and home food',
    synonyms: ['tiffin', 'dabba', 'mess', 'home cooked', 'meal service'],
  },
  {
    slug: 'groceries-shops',
    name: 'Groceries and specialty shops',
    synonyms: ['kirana', 'grocery', 'organic', 'imported food', 'regional food', 'sweets'],
  },
  {
    slug: 'tailoring',
    name: 'Tailoring and alterations',
    synonyms: ['tailor', 'darzi', 'alteration', 'stitching', 'blouse'],
  },
  {
    slug: 'laundry',
    name: 'Laundry and ironing',
    synonyms: ['dhobi', 'istri', 'press', 'dry cleaning', 'laundry'],
  },
  {
    slug: 'cobbler-keys',
    name: 'Cobbler and key maker',
    synonyms: ['mochi', 'shoe repair', 'duplicate key', 'locksmith', 'bag repair'],
  },
  {
    slug: 'doctors-clinics',
    name: 'Doctors and clinics',
    synonyms: [
      'doctor',
      'clinic',
      'dentist',
      'paediatrician',
      'pediatrician',
      'gynaecologist',
      'physiotherapy',
    ],
  },
  {
    slug: 'pharmacy-health',
    name: 'Pharmacy and health',
    synonyms: ['chemist', 'medical store', 'medicine', 'lab test', 'diagnostics'],
  },
  {
    slug: 'movers-packers',
    name: 'Movers and packers',
    synonyms: ['shifting', 'relocation', 'tempo', 'transport'],
  },
  {
    slug: 'furniture-home-setup',
    name: 'Furniture and home setup',
    synonyms: ['furniture', 'mattress', 'curtains', 'second hand', 'rental furniture'],
  },
  {
    slug: 'internet-mobile',
    name: 'Internet and mobile',
    synonyms: ['wifi', 'broadband', 'fibre', 'sim card', 'mobile recharge'],
  },
  {
    slug: 'gas-connection',
    name: 'Gas connection and cylinder',
    synonyms: ['lpg', 'gas cylinder', 'png', 'gas agency', 'stove repair'],
  },
  {
    slug: 'vehicles',
    name: 'Vehicle service and repair',
    synonyms: ['mechanic', 'bike service', 'car service', 'puncture', 'garage', 'driving school'],
  },
  {
    slug: 'electronics-repair',
    name: 'Phone and electronics repair',
    synonyms: ['mobile repair', 'laptop repair', 'screen replacement', 'tv repair'],
  },
  {
    slug: 'beauty-grooming',
    name: 'Beauty and grooming',
    synonyms: ['salon', 'parlour', 'barber', 'haircut', 'spa'],
  },
  {
    slug: 'fitness-sports',
    name: 'Fitness and sports',
    synonyms: ['gym', 'yoga', 'swimming', 'badminton', 'cricket'],
  },
  {
    slug: 'classes-tutors',
    name: 'Classes and tutors',
    synonyms: ['tuition', 'tutor', 'music class', 'dance class', 'language class', 'coaching'],
  },
  {
    slug: 'pets',
    name: 'Pet care',
    synonyms: ['vet', 'pet shop', 'grooming', 'pet boarding', 'dog walker'],
  },
  {
    slug: 'documents-government',
    name: 'Documents and government services',
    synonyms: [
      'aadhaar',
      'address change',
      'police verification',
      'notary',
      'rent agreement',
      'passport',
    ],
  },
  {
    slug: 'printing-stationery',
    name: 'Printing and stationery',
    synonyms: ['xerox', 'photocopy', 'print', 'stationery', 'passport photo'],
  },
  { slug: 'other', name: 'Something else', synonyms: [] },
];
