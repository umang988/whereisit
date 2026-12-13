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
      'Suggestions, votes and confirmations only count from verified people. This stops businesses faking support.',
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

  home: {
    title: 'Can you help?',
    listHeading: (area: string) => `Requests in ${area}`,
    emptyTitle: 'No open requests near you yet',
    emptyMessage: 'Ask something, or change your area.',
    ask: 'Ask something',
    changeArea: 'Change area',
    loadingMore: 'Loading more requests',
  },

  explore: {
    title: 'Explore',
    categories: 'Categories',
    alsoCalled: (words: string) => `Also: ${words}`,
    noCategories: 'No categories yet.',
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
    yours: 'This is your request.',
    notFound: {
      title: 'Request not found',
      message: 'It may have been removed. Requests that break the guidelines are taken down.',
    },
    backHome: 'Go to Home',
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
