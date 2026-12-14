import { InjectionToken } from '@angular/core';

/**
 * The version of the terms of use and community guidelines below, as the date
 * they were published (MOD-05). Every sign-in sends it, and the API records it
 * as accepted. Change it whenever `legal` changes.
 */
export const TERMS_VERSION = '2026-12-13';

/** "45 seconds", "2 minutes", "1 hour": a wait, rounded up to the unit people think in. */
function waitFor(seconds: number): string {
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

/** `2024-06` as "June 2024". */
function monthYear(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    Date.UTC(year, month - 1, 1),
  );
}

/** Whole months from `YYYY-MM` to now. */
function monthsSince(yearMonth: string, now = new Date()): number {
  const [year, month] = yearMonth.split('-').map(Number);
  return (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month);
}

/** "₹1,500": rupees with Indian digit grouping. */
function rupees(amount: number): string {
  return `₹${new Intl.NumberFormat('en-IN').format(amount)}`;
}

/** "just now", "5 min ago", "2 h ago", "3 days ago", then the date. */
function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(Date.parse(iso));
}

/** `20:30` as "8:30 pm". */
function clockTime(hhmm: string): string {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  })
    .format(Date.UTC(1970, 0, 1, hours, minutes))
    .toLowerCase();
}

/** "Sunday", "Sunday and Monday", "Saturday, Sunday and Monday". */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const DAY_NAMES = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
} as const;

/** `+912025678901` as "+91 20 2567 8901", `+919876543210` as "+91 98765 43210". */
function phoneNumber(e164: string): string {
  const digits = e164.replace(/^\+91/, '');
  if (!/^\d{10}$/.test(digits)) return e164;
  return /^[6-9]/.test(digits)
    ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
    : `+91 ${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
}

/** How long someone has lived in their city, as others see it next to their name. */
function tenure(person: {
  homeCity: string | null;
  inCitySince: string | null;
  bornHere: boolean;
}): string | null {
  const city = person.homeCity;
  if (!city) return null;
  if (person.bornHere) return `born and raised in ${city}`;
  if (!person.inCitySince) return null;
  const months = Math.max(0, monthsSince(person.inCitySince));
  if (months < 1) return `new to ${city} (this month)`;
  if (months < 12) return `new to ${city} (${months === 1 ? '1 month' : `${months} months`})`;
  const years = Math.floor(months / 12);
  return `${years === 1 ? '1 year' : `${years} years`} in ${city}`;
}

/** 45 as "0:45", for resend countdowns. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** "350 m", "1.2 km", "12 km". */
function distance(meters: number): string {
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 50) * 50)} m`;
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1).replace(/\.0$/, '')} km` : `${Math.round(km)} km`;
}

type Band = 'same_area' | 'under_2km' | 'under_5km' | 'under_10km' | 'farther';

/** Roughly where the suggester lives, from the API's band (REP-02). Never more precise. */
function livesNear(band: Band, area: string): string {
  switch (band) {
    case 'same_area':
      return `lives in ${area}`;
    case 'under_2km':
      return 'lives under 2 km away';
    case 'under_5km':
      return 'lives 2 to 5 km away';
    case 'under_10km':
      return 'lives 5 to 10 km away';
    case 'farther':
      return 'lives more than 10 km away';
  }
}

type Knowledge = 'regular' | 'once' | 'heard';

/** How they know, in the third person, for the trust line. Advice without a place reads differently. */
const KNOWS_PLACE: Record<Knowledge, string> = {
  regular: 'goes there regularly',
  once: 'has been once',
  heard: 'heard about it from a friend',
};
const KNOWS_ADVICE: Record<Knowledge, string> = {
  regular: 'knows from experience',
  once: 'tried it once',
  heard: 'heard it from a friend',
};

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

/**
 * Every user-facing string in the app (PRD §11: strings live outside the code
 * from day one). Hindi and a regional language arrive in R3: each is another
 * object of type `Messages`, so a missing string fails to compile.
 * Words follow the glossary in docs/design/UX.md §6.
 */
const en = {
  appName: 'WhereIsIt',

  common: {
    back: 'Back',
    cancel: 'Cancel',
    close: 'Close',
    retry: 'Try again',
    loading: 'Loading',
    selected: 'Selected',
    comingSoon: 'Coming soon',
  },

  errors: {
    network: {
      title: "You're offline",
      message: 'Check your connection and try again.',
    },
    server: {
      title: 'Something went wrong on our side',
      message: 'Try again in a moment.',
    },
    /** Short forms, for a message under a form field or button. */
    networkShort: "You're offline. Check your connection and try again.",
    serverShort: 'Something went wrong on our side. Try again in a moment.',
    rateLimited: (seconds: number) => `Too many tries. Try again in ${waitFor(seconds)}.`,
    suspended: 'This account is suspended. Contact support if you think this is a mistake.',
    signedOut: 'You were signed out. Sign in again to continue.',
  },

  /** Sign in (AUTH-02, AUTH-06), docs/design/UX.md §3. */
  signIn: {
    title: {
      post: 'Sign in to post your request',
      suggest: 'Sign in to suggest a place',
      vote: 'Sign in to vote',
      confirm: 'Sign in to confirm',
      addPlace: 'Sign in to add a place',
      general: 'Sign in',
    },
    intro: 'You can browse without an account. Sign in to ask people nearby and to help others.',
    google: 'Continue with Google',
    apple: 'Continue with Apple',
    orEmail: 'Or get a code by email',
    email: 'Email address',
    emailPlaceholder: 'you@example.com',
    sendCode: 'Send code',
    sending: 'Sending…',
    agreeBefore: 'By continuing you agree to the ',
    terms: 'terms',
    agreeMiddle: ' and ',
    guidelines: 'community guidelines',
    agreeAfter: '.',
    errors: {
      email: 'Enter an email address, like name@example.com.',
      notSent: "We couldn't send the code. Check the address and try again.",
      provider: (provider: string) =>
        `We couldn't sign you in with ${provider}. Try again, or get a code by email.`,
      providerOff: "This sign-in option isn't available right now. Get a code by email instead.",
    },
    code: {
      title: 'Check your email',
      sentTo: (email: string) => `Enter the code we sent to ${email}.`,
      spam: "Can't find it? Check your spam folder.",
      differentEmail: 'Use a different email',
    },
  },

  /** Entering a 6-digit code, by email or WhatsApp. */
  code: {
    label: '6-digit code',
    submit: 'Continue',
    checking: 'Checking…',
    resendIn: (seconds: number) => `Resend in ${clock(seconds)}`,
    resend: 'Resend code',
    resent: 'We sent a new code.',
    errors: {
      incomplete: 'Enter all 6 digits of the code.',
      wrong: (attemptsLeft: number) =>
        `That code isn't right. ${attemptsLeft === 1 ? '1 try' : `${attemptsLeft} tries`} left.`,
      expired: 'This code has expired. Ask for a new one.',
      attemptsUsed: 'Too many wrong tries. Ask for a new code.',
    },
  },

  /** First sign-in: name and time in the city (AUTH-03). */
  welcome: {
    title: 'Welcome to WhereIsIt',
    /** When someone without a name is about to post. */
    nameTitle: 'Add your name',
    intro:
      'People nearby see your name and how long you have lived here next to your requests and suggestions.',
    continue: 'Continue',
  },

  /** The profile form, on the welcome step and on Edit profile. */
  profileForm: {
    name: 'Your name',
    nameHelp: 'Shown with your requests and suggestions.',
    homeArea: 'Home area',
    homeAreaHelp: 'Where you live. People see the area, never your address.',
    homeAreaNone: 'Not set',
    chooseHomeArea: 'Choose your home area',
    changeHomeArea: (area: string) => `Home area: ${area}. Change`,
    tenure: (city: string) => `How long have you lived in ${city}?`,
    tenureNotSaid: 'Prefer not to say',
    moved: 'I moved here',
    bornHere: 'Born and raised here',
    since: 'Since',
    month: 'Month',
    year: 'Year',
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    save: 'Save',
    saving: 'Saving…',
    saved: 'Profile saved.',
    errors: {
      name: 'Enter your name, at least 2 characters.',
      month: 'Choose the month and year you moved here.',
      future: "That's in the future. Choose a past month.",
      homeArea: 'That area is no longer available. Choose another.',
    },
  },

  /** The one-time phone check (AUTH-08), docs/design/UX.md §3. */
  phone: {
    title: 'Verify your phone once',
    intro:
      'Only verified people can add places, suggest, vote and confirm. This stops businesses faking support.',
    private: 'Your number is never shown to anyone.',
    label: 'Mobile number',
    prefix: '+91',
    help: 'Indian mobile numbers only, for now.',
    send: 'Send code on WhatsApp',
    sending: 'Sending…',
    code: {
      title: 'Enter the code from WhatsApp',
      sentTo: (number: string) => `We sent a code on WhatsApp to +91 ${number}.`,
      differentNumber: 'Use a different number',
    },
    verified: 'Your phone is verified.',
    errors: {
      number: 'Enter a 10-digit Indian mobile number.',
      taken: 'This number is already verified on another account.',
      takenHelp: "If it's your number, contact support and we'll sort it out.",
      contactSupport: 'Contact support',
      alreadyVerified: 'Your account already has a verified phone.',
      notSent: "We couldn't send the WhatsApp message. Try again in a minute.",
    },
  },

  tabs: {
    label: 'Main',
    home: 'Home',
    explore: 'Explore',
    ask: 'Ask',
    activity: 'Activity',
    profile: 'Profile',
  },

  area: {
    changeLabel: (area: string) => `Your area: ${area}. Change area`,
    name: (locality: string, city: string) => `${locality}, ${city}`,
    picker: {
      titleFirstRun: 'Choose your area',
      titleChange: 'Change your area',
      titleHome: 'Your home area',
      homeHeading: 'Which area do you live in?',
      homeIntro: 'People see the area with your suggestions, never your address.',
      titleRequest: 'Where do you need it?',
      requestHeading: 'Which area should we ask in?',
      requestIntro: 'People who live near this area see your request.',
      cityHeading: 'Which city are you in?',
      heading: 'Which area are you in?',
      intro: 'We show requests and places near you. You can change this any time.',
      changeCity: 'Change city',
      useLocation: 'Use my location',
      locating: 'Finding your area…',
      locationReason: 'Used once to find your area. Never saved or shared.',
      orPick: 'Or pick from the list',
      search: 'Search areas',
      noMatch: (query: string) => `No area matches "${query}".`,
      noMatchHint: 'Check the spelling, or pick the nearest area.',
      noCities: {
        title: 'Not open yet',
        message: "WhereIsIt isn't open in any city yet.",
      },
      locate: {
        denied: 'Location is off for WhereIsIt. Pick your area from the list.',
        off: 'Location is turned off on your phone. Turn it on, or pick your area from the list.',
        unavailable: "We couldn't get your location. Pick your area from the list.",
        notCovered: "We don't cover where you are yet. Pick an area from the list.",
        network:
          "We couldn't check your location without a connection. Pick your area from the list.",
      },
    },
  },

  /** "Can you help?" (FEED-01): open requests nearby, unanswered first. */
  home: {
    title: 'Can you help?',
    listHeading: (area: string) => `Requests near ${area}`,
    emptyTitle: 'No open requests near you yet',
    emptyMessage: 'Ask something, or look farther away.',
    emptyFilteredTitle: 'No requests in your categories nearby',
    emptyFilteredMessage: 'Show every category, or look farther away.',
    ask: 'Ask something',
    changeArea: 'Change area',
    wider: 'Show requests farther away',
    showAll: 'Show all categories',
    loadingMore: 'Loading more requests',
    /** Where a request is, when it isn't the area being browsed. */
    away: (locality: string, meters: number) => `${locality} · ${distance(meters)}`,
    suggestions: (count: number) =>
      count === 0 ? 'No suggestions yet' : plural(count, 'suggestion', 'suggestions'),
    yours: 'Your request',
    categoriesAll: 'All categories',
    categoriesSome: (first: string, more: number) => (more > 0 ? `${first} and ${more} more` : first),
    categoriesLabel: (summary: string) => `Showing ${summary}. Change categories`,
  },

  /** Choosing the categories someone knows, for the feed. Kept on the device. */
  categoryFilter: {
    title: 'Categories you know',
    intro: 'See requests about these. Requests without a category always show.',
    all: 'All categories',
    done: 'Done',
  },

  explore: {
    title: 'Explore',
    categories: 'Categories',
    alsoCalled: (words: string) => `Also: ${words}`,
    noCategories: 'No categories yet.',
    places: (area: string) => `Places in ${area}`,
    addPlace: 'Add a place',
    noPlaces: 'No places added here yet',
    noPlacesMessage: 'Know a good shop or service nearby? Add it so others can find it.',
    placeMeta: (category: string, confirmations: number) =>
      confirmations > 0 ? `${category} · confirmed by ${confirmations}` : category,
    showMore: 'Show more places',
  },
  addPlace: {
    title: 'Add a place',
    name: 'Name',
    namePlaceholder: 'For example, Lakshmi Tailors',
    category: 'Category',
    categoryPlaceholder: 'Choose a category',
    categorySuggested: 'Suggested from the name. Tap to change.',
    where: 'Where is it?',
    mapLabel: 'Map. Move it, or tap on it, to put the pin on the place.',
    mapHelp: 'Move the map or tap on it to put the pin on the place.',
    pinPlaced: 'The pin is placed. Move the map or tap to adjust it.',
    useMyLocation: 'Use my location',
    locating: 'Finding you…',
    locationHelp: '"Use my location" works when you\'re at the place.',
    approximate:
      'Your phone shared only an approximate location. Move the map or tap to put the pin on the place.',
    locate: {
      denied: 'Location is off for WhereIsIt. Move the map or search for the area instead.',
      off: "Your phone's location is turned off. Move the map or search for the area instead.",
      unavailable: "We couldn't get your location. Move the map or search for the area instead.",
    },
    search: 'Search for an area',
    searchLabel: 'Area or landmark',
    searchPlaceholder: 'For example, Baner',
    searchButton: 'Search',
    searching: 'Searching…',
    searchResults: 'Choose one to move the map there.',
    afterSearch: 'Now move the map or tap on it to put the pin exactly on the place.',
    areaOnly: (area: string) =>
      `The pin is in the middle of ${area}. Add the address so people can find the place.`,
    searchNone: (query: string) => `Nothing found for "${query}". Try the name of the area.`,
    address: 'Address or directions (optional)',
    addressPlaceholder: 'For example, Shop 4, opposite the bus stop',
    phone: 'Phone (optional)',
    phoneHelp: 'Only add a number the business shares publicly.',
    addPhoto: 'Add photo',
    photoAlt: 'Photo of the place',
    addHours: 'Add opening hours',
    hours: 'Opening hours',
    removeHours: 'Remove opening hours',
    opens: 'Opens',
    closes: 'Closes',
    closedOn: 'Closed on',
    days: {
      mon: 'Mon',
      tue: 'Tue',
      wed: 'Wed',
      thu: 'Thu',
      fri: 'Fri',
      sat: 'Sat',
      sun: 'Sun',
    },
    dayNames: DAY_NAMES,
    similarTitle: 'Is it one of these?',
    similarIntro: 'A place with a similar name is close to the pin.',
    similarMeta: (category: string, metres: number) =>
      metres < 10 ? `${category} · right by the pin` : `${category} · ${metres} m away`,
    useThis: "Yes, it's this one",
    different: "No, it's a different place",
    publicNote: "Everyone can see the places you add. Your name isn't shown with them.",
    add: 'Add place',
    adding: 'Adding…',
    added: 'Place added. Thanks for helping people find it.',
    errors: {
      name: "Enter the place's name.",
      category: 'Choose a category.',
      pin: 'Put the pin on the place: move the map, use your location, or search for the area.',
      phone: 'Enter a 10-digit number, with the area code for a landline.',
      hours: 'Enter an opening and a closing time, and make them different.',
      hoursClosedDays: 'A place has to open on at least one day.',
      offensive: 'Remove the offensive words.',
      outsideArea: "We don't cover this spot yet. Put the pin in one of our areas.",
      duplicate: 'Check the similar places above first.',
      tooMany: (seconds: number) =>
        `You've added a lot of places. You can add more in ${waitFor(seconds)}.`,
    },
  },
  place: {
    title: 'Place',
    meta: (category: string, locality: string, city: string) =>
      `${category} · ${locality}, ${city}`,
    confirmations: (count: number) =>
      count === 0
        ? 'Not confirmed yet'
        : count === 1
          ? 'Confirmed by 1 person'
          : `Confirmed by ${count} people`,
    call: 'Call',
    callLabel: (name: string) => `Call ${name}`,
    directions: 'Directions',
    directionsLabel: (name: string) => `Directions to ${name}`,
    closed: 'Reported closed',
    closedMessage: 'People say this place has closed. Check before you go.',
    whatLocalsSay: 'What locals say',
    noQuotes: 'No suggestions mention this place yet',
    noQuotesMessage: 'When locals suggest it on a request, what they say shows here.',
    quoteBy: (name: string | null, knowledge: Knowledge) =>
      `${name ?? 'A WhereIsIt member'}, ${KNOWS_PLACE[knowledge]}`,
    quotesFailed: "We couldn't load what locals say.",
    details: 'Details',
    address: 'Address',
    phone: 'Phone',
    phoneNumber,
    hours: 'Hours',
    hoursOpen: (opens: string, closes: string) => `${clockTime(opens)} to ${clockTime(closes)}`,
    hoursClosed: (days: readonly (keyof typeof DAY_NAMES)[]) =>
      days.length === 0 ? 'Open every day' : `Closed on ${andList(days.map((d) => DAY_NAMES[d]))}`,
    checked: (iso: string) => `Added by the community · last checked ${timeAgo(iso)}`,
    mapLabel: (name: string) => `Map showing where ${name} is`,
    photoAlt: (name: string) => `Photo of ${name}`,
    notFound: {
      title: 'Place not found',
      message: 'It may have been removed. Places that break the guidelines are taken down.',
    },
    backToExplore: 'Go to Explore',
  },
  map: {
    loading: 'Loading the map…',
    failed: "The map couldn't load.",
  },

  /** Post a request (ASK-01), docs/design/UX.md §3. */
  ask: {
    title: 'Ask people nearby',
    what: 'What do you need?',
    whatPlaceholder: 'For example: a tailor who can alter a blazer by Friday',
    details: 'Details (optional)',
    detailsPlaceholder: 'Size, brand, budget, when you are free…',
    category: 'Category',
    categoryPlaceholder: 'Choose a category',
    categoryNone: 'Not sure',
    categorySuggested: 'Suggested from what you wrote. Tap to change.',
    where: 'Where',
    when: 'When do you need it?',
    urgency: { today: 'Today', this_week: 'This week', whenever: 'Any time' },
    addPhoto: 'Add photo',
    photoAlt: 'Your photo',
    removePhoto: 'Remove photo',
    photoPreparing: 'Getting your photo ready…',
    photoUploading: 'Uploading photo…',
    photoWaiting: 'The photo uploads when you post.',
    retryPhoto: 'Try the photo again',
    addBudget: 'Add budget',
    budget: 'Budget (₹)',
    budgetHelp: 'Roughly what you want to spend.',
    removeBudget: 'Remove budget',
    publicNote: 'People nearby will see your request with your name and area.',
    post: 'Post request',
    posting: 'Posting…',
    posted: 'Your request is posted.',
    errors: {
      title: 'Say a little more: at least 10 characters.',
      offensive: 'Remove the offensive words to post this.',
      area: 'That area is no longer available. Choose another.',
      category: 'That category is no longer available. Choose another.',
      budget: 'Enter the budget in whole rupees, or remove it.',
      tooMany: (seconds: number) =>
        `You've posted a lot in the last hour. You can post again in ${waitFor(seconds)}.`,
      offline: "You're offline. Your request is saved on this device, and we'll post it when you're back online.",
    },
  },

  /** A request as anyone sees it, docs/design/UX.md §3. */
  request: {
    title: 'Request',
    meta: (area: string, iso: string) => `${area} · ${timeAgo(iso)}`,
    urgency: { today: 'Needed today', this_week: 'Needed this week', whenever: 'No rush' },
    budget: (amount: number) => `Budget about ${rupees(amount)}`,
    photoAlt: (title: string) => `Photo with the request: ${title}`,
    suggestions: (count: number) => `Suggestions from locals (${count})`,
    noSuggestions: 'No suggestions yet',
    noSuggestionsMessage: (area: string) => `People near ${area} can suggest places here.`,
    beFirst: 'Know a good place? Be the first to suggest one.',
    suggest: 'Suggest a place',
    suggestionsFailed: "We couldn't load the suggestions.",
    yours: 'This is your request.',
    notFound: {
      title: 'Request not found',
      message: 'It may have been removed. Requests that break the guidelines are taken down.',
    },
    backHome: 'Go to Home',
  },

  /** A suggestion on a request (ANS-01..04) with its trust line (REP-02), docs/design/UX.md §5. */
  suggestion: {
    /** AffiliationLabel: shown before what they wrote. */
    affiliation: {
      owner_or_staff: 'Owner or staff',
      family_or_friend: 'Family or friend runs it',
    },
    placeMeta: (locality: string, meters: number) => `${locality} · ${distance(meters)}`,
    /** "Arjun Kale lives 2 to 5 km away, 9 years in Pune, goes there regularly". */
    trustLine: (
      name: string | null,
      band: Band | null,
      area: string,
      person: { homeCity: string | null; inCitySince: string | null; bornHere: boolean },
      knowledge: Knowledge,
      aboutPlace: boolean,
    ) => {
      const who = name ?? 'A WhereIsIt member';
      return [
        band ? `${who} ${livesNear(band, area)}` : who,
        tenure(person),
        (aboutPlace ? KNOWS_PLACE : KNOWS_ADVICE)[knowledge],
      ]
        .filter(Boolean)
        .join(', ');
    },
    /** Their suggestions that worked out for the asker. */
    confirmedSuggestions: (count: number) => plural(count, 'confirmed suggestion', 'confirmed suggestions'),
    helpful: 'Helpful',
    helpfulCount: (count: number) => `${plural(count, 'person', 'people')} found this helpful`,
    yours: 'Your suggestion',
    voteFailed: "We couldn't save that. Try again.",
  },

  /** Suggest a place, or give advice, on a request (ANS-01..03), docs/design/UX.md §3. */
  suggest: {
    title: 'Suggest a place',
    forRequest: (title: string) => `For: ${title}`,
    place: 'Which place?',
    placeOptional: 'Not about one place? Skip this and just write your advice.',
    search: 'Search places nearby',
    searchPlaceholder: 'Name of the shop or service',
    nearby: (category: string) => `${category} nearby`,
    placeMeta: (category: string, locality: string, meters?: number) =>
      [category, locality, meters === undefined ? '' : distance(meters)].filter(Boolean).join(' · '),
    found: (count: number) => (count === 0 ? 'No places found' : plural(count, 'place', 'places') + ' found'),
    noResults: (typed: string) => `No place called "${typed}" nearby yet. Add it below.`,
    searchFailed: "We couldn't search right now. Try again, or add the place.",
    addPlace: "Add a place that isn't listed",
    change: 'Change place',
    alreadyHere: 'Already suggested here',
    alreadySuggested:
      'Someone already suggested this place on this request. Mark their suggestion helpful instead.',
    seeIt: 'See the suggestions',
    why: 'Why do you recommend it?',
    whyPlaceholder: "What's good about it? Prices, who to ask for, when to go…",
    advice: 'Your advice',
    advicePlaceholder: 'Where to look, who to ask, what to watch out for…',
    how: 'How do you know?',
    howPlace: { regular: 'I go there regularly', once: "I've been once", heard: 'A friend told me' },
    howAdvice: {
      regular: 'From my own experience',
      once: 'I tried it once',
      heard: 'A friend told me',
    },
    connected: 'Are you connected to this place?',
    connectedOptions: {
      none: 'No',
      owner_or_staff: 'I own or work there',
      family_or_friend: 'Family or a friend runs it',
    },
    connectedHelp: "Saying so is fine. It's shown with your suggestion. Hiding it breaks the guidelines.",
    publicNote:
      "People see your suggestion with your name, how long you've lived here and roughly how far away you live.",
    post: 'Post suggestion',
    posting: 'Posting…',
    posted: 'Thanks! Your suggestion is posted.',
    yourRequest: {
      title: 'This is your request',
      message: 'People nearby suggest places here. Mark the ones that help.',
    },
    closed: {
      title: 'This request is closed',
      message: 'It no longer takes suggestions.',
    },
    backToRequest: 'Back to the request',
    errors: {
      body: 'Say a little more: at least 10 characters.',
      how: 'Choose how you know.',
      connected: 'Say whether you are connected to this place.',
      offensive: 'Remove the offensive words.',
      contact:
        "Phone numbers and links can't go in a suggestion. Add them to the place's details instead.",
      placeUnavailable: 'This place is closed or no longer listed. Choose another.',
      tooMany: "You've already made 3 suggestions on this request.",
      closed: 'This request no longer takes suggestions.',
      ownRequest: "You can't suggest on your own request.",
      tooManyHour: (seconds: number) =>
        `You've suggested a lot in the last hour. You can suggest again in ${waitFor(seconds)}.`,
      offline:
        "You're offline. Your suggestion is saved on this device, and we'll post it when you're back online.",
    },
  },

  /** Someone as others see them, next to what they posted. */
  person: {
    unnamed: 'A WhereIsIt member',
    line: (
      name: string | null,
      person: { homeCity: string | null; inCitySince: string | null; bornHere: boolean },
    ) => {
      const shown = name ?? 'A WhereIsIt member';
      const time = tenure(person);
      return time ? `${shown}, ${time}` : shown;
    },
  },

  activity: {
    title: 'Activity',
    emptyTitle: 'Nothing here yet',
    emptyMessage: 'Requests you post and suggestions you make will show here.',
  },

  profile: {
    title: 'Profile',
    yourArea: 'Your area',
    about: 'WhereIsIt helps you find things and services by asking people who live nearby.',
    signedOut: {
      title: 'Ask and help as yourself',
      message: 'Sign in to post requests, suggest places and build your local reputation.',
      signIn: 'Sign in',
    },
    noName: 'Add your name',
    inCitySince: (city: string, since: string) => `In ${city} since ${monthYear(since)}`,
    bornHere: (city: string) => `Born and raised in ${city}`,
    livesIn: (area: string) => `Lives in ${area}`,
    edit: 'Edit profile',
    phone: 'Phone',
    phoneVerified: (masked: string) => `Verified: ${masked}`,
    phoneNotVerified: 'Not verified. Needed to suggest, vote and confirm.',
    verifyPhone: 'Verify phone',
    terms: 'Terms of use',
    guidelines: 'Community guidelines',
    account: 'Account',
    signOut: 'Sign out',
    signOutEverywhere: 'Sign out on all devices',
    signOutEverywhereConfirm: {
      header: 'Sign out on all devices?',
      message: 'You will need to sign in again on every phone and browser, including this one.',
      confirm: 'Sign out everywhere',
    },
    signedOutToast: 'You are signed out.',
  },

  editProfile: {
    title: 'Edit profile',
  },

  /** The profile photo (AUTH-03), on Edit profile. */
  /** Problems with a photo being added, wherever it is added. */
  photo: {
    preparing: 'Getting your photo ready…',
    uploading: 'Uploading photo…',
    waiting: 'The photo uploads when you send this.',
    retry: 'Try the photo again',
    remove: 'Remove photo',
    errors: {
      type: "This photo type can't be used. Choose a JPEG, PNG or WebP photo.",
      tooLarge: 'This photo is too large. Choose a smaller one.',
      failed: "We couldn't upload the photo.",
      unreadable: "We couldn't use this photo. Choose another.",
    },
  },

  profilePhoto: {
    label: 'Profile photo',
    add: 'Add photo',
    change: 'Change photo',
    remove: 'Remove photo',
    uploading: 'Uploading…',
    help: 'Shown with your requests and suggestions.',
    saved: 'Photo saved.',
    removed: 'Photo removed.',
    alt: 'Your profile photo',
  },

  /**
   * Terms of use and community guidelines (MOD-05). DRAFT: written from the
   * product rules for testing; the founder and a lawyer must review both
   * before launch (PRD §12). Change TERMS_VERSION when either changes.
   */
  legal: {
    draftNotice: 'Draft for testing. The final version will be published before launch.',
    updated: (date: string) => `Last updated ${date}`,
    terms: {
      title: 'Terms of use',
      sections: [
        {
          heading: 'What WhereIsIt is',
          body: 'WhereIsIt helps people find things and services in their city by asking people who live nearby. Suggestions come from the community. Check details such as prices and opening hours yourself before you rely on them.',
        },
        {
          heading: 'Your account',
          body: 'You sign in with Google, Apple or a code sent to your email. To suggest, vote or confirm, you verify a phone number once. One person, one account: each phone number can belong to one account only. Keep your sign-in to yourself.',
        },
        {
          heading: 'What you post',
          body: 'You are responsible for your requests, suggestions and photos. Post only what you have the right to share. By posting, you let WhereIsIt show it in the app and on its website. Follow the community guidelines.',
        },
        {
          heading: 'Businesses',
          body: 'Businesses pay to publish listings, business responses and promotions. These are always labelled "Business" or "Sponsored", and payment never changes community rankings, confirmations or reputation.',
        },
        {
          heading: 'Your privacy',
          body: 'Others never see your exact location or your phone number: they see your area and roughly how far away you are. Photos have their location data removed.',
        },
        {
          heading: 'When things go wrong',
          body: 'We may remove content or limit or suspend accounts that break these terms or the community guidelines. If you think we made a mistake, contact support.',
        },
      ],
    },
    guidelines: {
      title: 'Community guidelines',
      sections: [
        {
          heading: 'Suggest what you know',
          body: 'Suggest places and services you know. Say how you know them: you go regularly, you went once, or you heard about it.',
        },
        {
          heading: 'Say if you are connected',
          body: 'If you own or work at a place, or family or friends run it, say so when you suggest it.',
        },
        {
          heading: 'One person, one voice',
          body: "Use one account. Don't vote for or confirm your own suggestions, or a business you are connected to.",
        },
        {
          heading: 'No paid praise',
          body: "Don't take money, discounts or favours for suggestions, votes or confirmations. Businesses reach people through labelled business responses instead.",
        },
        {
          heading: 'Be kind',
          body: 'No harassment, hate, threats or discrimination. Disagree with suggestions, not with people.',
        },
        {
          heading: 'Keep personal details private',
          body: "Don't post anyone's phone number, address or photo without their permission. Phone numbers and links belong in a place's details, not in suggestions.",
        },
        {
          heading: 'Keep it legal and safe',
          body: 'Nothing illegal or dangerous, and no spam.',
        },
        {
          heading: 'Report problems',
          body: 'Use Report on anything that breaks these guidelines. Moderators review every report. Accounts that break the guidelines can be limited or suspended.',
        },
      ],
    },
  },
};

export type Messages = typeof en;

export const MESSAGES = new InjectionToken<Messages>('MESSAGES', {
  providedIn: 'root',
  factory: () => en,
});
