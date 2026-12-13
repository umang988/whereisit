import { InjectionToken } from '@angular/core';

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
    emptyTitle: 'No open requests near you yet',
    emptyMessage: 'Ask something, or change your area.',
    ask: 'Ask something',
    changeArea: 'Change area',
  },

  explore: {
    title: 'Explore',
    categories: 'Categories',
    alsoCalled: (words: string) => `Also: ${words}`,
    noCategories: 'No categories yet.',
  },

  ask: {
    title: 'Ask people nearby',
    placeholderTitle: (area: string) => `Ask people near ${area}`,
    placeholderMessage: 'Posting requests is coming soon.',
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
  },
};

export type Messages = typeof en;

export const MESSAGES = new InjectionToken<Messages>('MESSAGES', {
  providedIn: 'root',
  factory: () => en,
});
